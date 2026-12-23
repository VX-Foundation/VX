import { cloneValue, deletePath, getPath, setPath } from './path.js';
import type {
  FieldSnapshot,
  FormControllerOptions,
  FormPath,
  FormSnapshot,
  FormStatus,
  FormSubmissionProgress,
  FormSubmissionResult,
  SubmitContext,
  ValidationIssue,
  ValidationPhase
} from './types.js';

type Listener<T> = (snapshot: FormSnapshot<T>) => void;
type FieldListener = (snapshot: FieldSnapshot) => void;

interface FieldMeta {
  touched: boolean;
  visited: boolean;
  pending: boolean;
  errors: ValidationIssue[];
}

export class FormController<T extends Record<string, unknown>, R = unknown> {
  private values: T;
  private initialValues: T;
  private status: FormStatus = 'idle';
  private submitted = false;
  private submitCount = 0;
  private result: unknown;
  private progress: FormSubmissionProgress | undefined;
  private activeStep: string | null;
  private issues: ValidationIssue[] = [];
  private readonly fields = new Map<FormPath, FieldMeta>();
  private readonly listeners = new Set<Listener<T>>();
  private readonly fieldListeners = new Map<FormPath, Set<FieldListener>>();
  private submitController: AbortController | null = null;
  private validateController: AbortController | null = null;
  private readonly fieldValidations = new Map<AbortController, readonly FormPath[]>();
  private enhancedSubmissionCancel: (() => void) | null = null;
  private optimisticRollbacks: (() => void)[] = [];

  constructor(private readonly options: FormControllerOptions<T, R>) {
    this.initialValues = cloneValue(options.initialValues);
    this.values = cloneValue(options.state?.values ?? options.initialValues);
    this.activeStep = Object.keys(options.steps ?? {})[0] ?? null;
    if (options.state) {
      this.submitted = options.state.submitted ?? true;
      this.submitCount = options.state.submitCount ?? 1;
      this.status = 'failure';
      this.result = options.state.formError;
      this.applyIssues((options.state.fieldErrors ?? []).map((issue) => ({ ...issue, phase: 'server' })));
      for (const issue of options.state.fieldErrors ?? []) this.ensureField(issue.path).touched = true;
    }
  }

  get config(): Readonly<Pick<FormControllerOptions<T, R>, 'id' | 'action' | 'method' | 'enhance' | 'focusErrors' | 'resetOnSuccess'>> {
    return Object.freeze({
      ...(this.options.id ? { id: this.options.id } : {}),
      ...(this.options.action ? { action: this.options.action } : {}),
      ...(this.options.method ? { method: this.options.method } : {}),
      ...(this.options.enhance !== undefined ? { enhance: this.options.enhance } : {}),
      ...(this.options.focusErrors !== undefined ? { focusErrors: this.options.focusErrors } : {}),
      ...(this.options.resetOnSuccess !== undefined ? { resetOnSuccess: this.options.resetOnSuccess } : {})
    });
  }

  get snapshot(): FormSnapshot<T> {
    const dirty = !deepEqual(this.values, this.initialValues);
    const touched = Array.from(this.fields.values()).some((field) => field.touched);
    const pending = this.status === 'validating' || this.status === 'submitting' || Array.from(this.fields.values()).some((field) => field.pending);
    const snapshot: FormSnapshot<T> = {
      values: cloneValue(this.values),
      initialValues: cloneValue(this.initialValues),
      status: this.status,
      dirty,
      touched,
      valid: this.issues.length === 0,
      pending,
      submitted: this.submitted,
      submitCount: this.submitCount,
      activeStep: this.activeStep,
      errors: [...this.issues]
    };
    if (this.result !== undefined) snapshot.result = this.result;
    if (this.progress !== undefined) snapshot.progress = Object.freeze({ ...this.progress });
    return snapshot;
  }

  field(path: FormPath): FieldSnapshot {
    const meta = this.ensureField(path);
    const value = getPath(this.values, path);
    const initialValue = getPath(this.initialValues, path);
    return {
      path,
      value,
      initialValue,
      dirty: !deepEqual(value, initialValue),
      touched: meta.touched,
      visited: meta.visited,
      pending: meta.pending,
      valid: meta.errors.length === 0,
      errors: [...meta.errors]
    };
  }

  subscribe(listener: Listener<T>): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => this.listeners.delete(listener);
  }

  subscribeField(path: FormPath, listener: FieldListener): () => void {
    const listeners = this.fieldListeners.get(path) ?? new Set<FieldListener>();
    listeners.add(listener);
    this.fieldListeners.set(path, listeners);
    listener(this.field(path));
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.fieldListeners.delete(path);
    };
  }

  getValue(path: FormPath): unknown { return getPath(this.values, path); }

  setValue(path: FormPath, value: unknown, options: { touch?: boolean; validate?: boolean } = {}): void {
    this.values = setPath(this.values, path, value);
    this.cancelValidation([path]);
    const meta = this.ensureField(path);
    if (options.touch) meta.touched = true;
    this.clearFieldErrors(path);
    this.emit(path);
    if (options.validate ?? this.shouldValidate('input')) void this.validateField(path, 'input');
  }

  remove(path: FormPath): void {
    this.values = deletePath(this.values, path);
    this.cancelValidation();
    this.fields.delete(path);
    this.issues = this.issues.filter((issue) => issue.path !== path && !issue.path.startsWith(`${path}.`));
    this.rebuildFieldIssues();
    this.emit('');
  }

  append(path: FormPath, value: unknown): void {
    const current = this.getValue(path);
    if (!Array.isArray(current)) throw new TypeError(`Form field '${path}' is not an array.`);
    this.setValue(path, [...current, value]);
  }

  insert(path: FormPath, index: number, value: unknown): void {
    const current = this.getValue(path);
    if (!Array.isArray(current)) throw new TypeError(`Form field '${path}' is not an array.`);
    const next = [...current];
    next.splice(index, 0, value);
    this.setValue(path, next);
  }

  move(path: FormPath, from: number, to: number): void {
    const current = this.getValue(path);
    if (!Array.isArray(current)) throw new TypeError(`Form field '${path}' is not an array.`);
    if (from < 0 || from >= current.length || to < 0 || to >= current.length) throw new RangeError('Array field move index is out of range.');
    const next = [...current];
    const [entry] = next.splice(from, 1);
    next.splice(to, 0, entry);
    this.setValue(path, next);
  }

  focus(path: FormPath): void {
    const meta = this.ensureField(path);
    meta.visited = true;
    this.emit(path);
  }

  blur(path: FormPath): void {
    const meta = this.ensureField(path);
    meta.touched = true;
    this.emit(path);
    if (this.shouldValidate('blur')) void this.validateField(path, 'blur');
  }

  setStep(step: string): void {
    if (!this.options.steps?.[step]) throw new TypeError(`Unknown form step '${step}'.`);
    this.activeStep = step;
    this.emit();
  }

  async nextStep(): Promise<boolean> {
    const names = Object.keys(this.options.steps ?? {});
    if (!this.activeStep || names.length === 0) return true;
    const paths = this.options.steps?.[this.activeStep] ?? [];
    const valid = await this.validatePaths(paths, 'submit');
    if (!valid) return false;
    const index = names.indexOf(this.activeStep);
    if (index >= 0 && index < names.length - 1) this.activeStep = names[index + 1]!;
    this.emit();
    return true;
  }

  previousStep(): void {
    const names = Object.keys(this.options.steps ?? {});
    if (!this.activeStep) return;
    const index = names.indexOf(this.activeStep);
    if (index > 0) this.activeStep = names[index - 1]!;
    this.emit();
  }

  async validate(phase: ValidationPhase = 'submit'): Promise<boolean> {
    this.cancelValidation();
    const controller = new AbortController();
    this.validateController = controller;
    this.status = 'validating';
    this.emit();
    try {
      const result = await this.options.schema.parseAsync(this.values, { phase, root: this.values, signal: controller.signal });
      if (controller.signal.aborted) return false;
      this.applyIssues(result.issues);
      this.status = result.success ? 'idle' : 'failure';
      this.emit('');
      return result.success;
    } catch (error) {
      if (controller.signal.aborted) return false;
      this.status = 'failure';
      this.emit();
      throw error;
    } finally {
      if (this.validateController === controller) this.validateController = null;
    }
  }

  async validateField(path: FormPath, phase: ValidationPhase = 'input'): Promise<boolean> {
    return this.validatePaths([path], phase);
  }

  async submit(): Promise<FormSubmissionResult<R>> {
    this.cancelSubmission();
    this.cancelValidation();
    const controller = new AbortController();
    this.submitController = controller;
    this.submitted = true;
    this.submitCount += 1;
    this.status = 'validating';
    this.progress = undefined;
    this.emit();

    const cancelled = (): FormSubmissionResult<R> => ({ ok: false, status: 499, formError: 'Submission cancelled.', fieldErrors: [] });
    try {
      const validation = await this.options.schema.parseAsync(this.values, { phase: 'submit', root: this.values, signal: controller.signal });
      if (controller.signal.aborted) return cancelled();
      this.applyIssues(validation.issues);
      if (!validation.success) {
        this.status = 'failure';
        this.emit('');
        return { ok: false, status: 422, fieldErrors: validation.issues };
      }

      if (!this.options.submit) {
        this.status = 'success';
        this.emit('');
        return { ok: true, status: 200, data: validation.value as unknown as R };
      }

      this.status = 'submitting';
      this.emit('');
      const context: SubmitContext<T> = {
        values: cloneValue(validation.value as T),
        signal: controller.signal,
        optimistic: (apply, rollback) => {
          if (this.submitController !== controller) throw new Error('Submission is no longer active.');
          const snapshot = apply();
          if (this.submitController === controller) this.optimisticRollbacks.push(() => rollback(snapshot));
          else rollback(snapshot);
          return snapshot;
        },
        reportProgress: (loaded, total) => {
          if (this.submitController !== controller) return;
          this.progress = progressSnapshot(loaded, total);
          this.emit();
        }
      };

      const result = await this.options.submit(context);
      if (controller.signal.aborted) return cancelled();
      this.result = result.ok ? result.data : result.formError;
      this.progress = undefined;
      if (result.ok) {
        this.status = 'success';
        this.optimisticRollbacks = [];
        if (result.reset ?? this.options.resetOnSuccess) {
          this.submitController = null;
          this.reset();
          return result;
        }
      } else {
        this.status = 'failure';
        this.applyIssues(result.fieldErrors);
        this.rollbackOptimistic();
      }
      this.emit('');
      return result;
    } catch (error) {
      if (controller.signal.aborted) return cancelled();
      this.status = 'failure';
      this.progress = undefined;
      this.rollbackOptimistic();
      const message = error instanceof Error ? error.message : 'Form submission failed.';
      this.result = message;
      this.emit();
      return { ok: false, status: 500, formError: message, fieldErrors: [] };
    } finally {
      if (this.submitController === controller) this.submitController = null;
    }
  }

  private cancelSubmission(): void {
    this.enhancedSubmissionCancel?.();
    this.enhancedSubmissionCancel = null;
    this.submitController?.abort();
    this.submitController = null;
    this.rollbackOptimistic();
  }

  cancel(): void {
    this.cancelSubmission();
    this.cancelValidation();
    this.status = 'idle';
    this.progress = undefined;
    this.emit();
  }

  /** Begins a browser-enhanced HTTP submission owned by this controller. */
  beginEnhancedSubmission(cancel: () => void): void {
    this.cancelSubmission();
    this.cancelValidation();
    this.enhancedSubmissionCancel = cancel;
    this.submitted = true;
    this.submitCount += 1;
    this.status = 'submitting';
    this.progress = undefined;
    this.result = undefined;
    this.emit();
  }

  /** Reports upload progress for the active enhanced submission. */
  reportEnhancedProgress(loaded: number, total?: number): void {
    if (this.status !== 'submitting') return;
    this.progress = progressSnapshot(loaded, total);
    this.emit();
  }

  /** Commits the result of the active enhanced HTTP submission. */
  finishEnhancedSubmission(result: FormSubmissionResult<R>): void {
    if (!this.enhancedSubmissionCancel) return;
    this.cancelValidation();
    this.enhancedSubmissionCancel = null;
    this.progress = undefined;
    this.result = result.ok ? result.data : result.formError;
    if (result.ok) {
      this.status = 'success';
      this.issues = [];
      this.rebuildFieldIssues();
    } else {
      this.status = 'failure';
      this.applyIssues(result.fieldErrors.map((issue) => ({ ...issue, phase: issue.phase ?? 'server' })));
    }
    this.emit('');
  }

  reset(values: T = this.initialValues): void {
    this.cancelSubmission();
    this.cancelValidation();
    this.values = cloneValue(values);
    this.initialValues = cloneValue(values);
    this.status = 'idle';
    this.submitted = false;
    this.result = undefined;
    this.progress = undefined;
    this.issues = [];
    this.fields.clear();
    this.emit('');
  }

  setServerErrors(issues: readonly ValidationIssue[], formError?: string): void {
    this.cancelValidation();
    this.applyIssues(issues.map((issue) => ({ ...issue, phase: 'server' })));
    this.status = 'failure';
    this.result = formError;
    this.emit('');
  }

  private shouldValidate(phase: ValidationPhase): boolean { return (this.options.validateOn ?? ['blur', 'submit']).includes(phase); }
  private ensureField(path: FormPath): FieldMeta { const current = this.fields.get(path); if (current) return current; const created = { touched: false, visited: false, pending: false, errors: [] }; this.fields.set(path, created); return created; }
  private clearFieldErrors(path: FormPath): void { this.issues = this.issues.filter((issue) => issue.path !== path && !issue.path.startsWith(`${path}.`)); this.rebuildFieldIssues(); }
  private applyIssues(issues: readonly ValidationIssue[]): void { this.issues = [...issues]; this.rebuildFieldIssues(); }
  private rebuildFieldIssues(): void { for (const meta of this.fields.values()) meta.errors = []; for (const issue of this.issues) this.ensureField(issue.path).errors.push(issue); }
  private rollbackOptimistic(): void { for (const rollback of [...this.optimisticRollbacks].reverse()) rollback(); this.optimisticRollbacks = []; }
  private cancelFieldValidations(paths?: readonly FormPath[]): void {
    for (const [controller, activePaths] of this.fieldValidations) {
      if (!paths || paths.some((path) => activePaths.some((active) => pathsOverlap(active, path)))) {
        this.fieldValidations.delete(controller);
        controller.abort();
      }
    }
  }

  private cancelValidation(paths?: readonly FormPath[]): void {
    if (this.validateController) {
      this.validateController.abort();
      this.validateController = null;
      if (this.status === 'validating') this.status = 'idle';
    }
    this.cancelFieldValidations(paths);
  }

  private async validatePaths(paths: readonly FormPath[], phase: ValidationPhase): Promise<boolean> {
    this.cancelFieldValidations(paths);
    const controller = new AbortController();
    this.fieldValidations.set(controller, paths);
    try {
      const result = await this.options.schema.parseAsync(this.values, { phase, root: this.values, signal: controller.signal });
      if (controller.signal.aborted) return false;
      const matches = (issue: ValidationIssue) => paths.some((path) => issue.path === path || issue.path.startsWith(`${path}.`));
      const relevant = result.issues.filter(matches);
      this.applyIssues([...this.issues.filter((issue) => !matches(issue)), ...relevant]);
      this.emit(paths.length === 1 ? paths[0] : '');
      return relevant.length === 0;
    } catch (error) {
      if (controller.signal.aborted) return false;
      throw error;
    } finally {
      this.fieldValidations.delete(controller);
    }
  }

  // An empty path represents the entire value tree. Status-only updates omit the path.
  private emit(path?: FormPath): void {
    const snapshot = this.snapshot;
    for (const listener of this.listeners) listener(snapshot);
    if (path === undefined) return;
    for (const [name, listeners] of this.fieldListeners) {
      if (!pathsOverlap(path, name)) continue;
      const field = this.field(name);
      for (const listener of listeners) listener(field);
    }
  }
}

function pathsOverlap(left: FormPath, right: FormPath): boolean {
  return !left || !right || left === right || left.startsWith(`${right}.`) || right.startsWith(`${left}.`);
}

function progressSnapshot(loaded: number, total?: number): FormSubmissionProgress {
  const safeLoaded = Number.isFinite(loaded) && loaded >= 0 ? loaded : 0;
  const safeTotal = total !== undefined && Number.isFinite(total) && total > 0 ? total : undefined;
  return Object.freeze({
    loaded: safeLoaded,
    ...(safeTotal !== undefined ? { total: safeTotal, ratio: Math.min(1, safeLoaded / safeTotal) } : {})
  });
}

export function createForm<T extends Record<string, unknown>, R = unknown>(options: FormControllerOptions<T, R>): FormController<T, R> {
  return new FormController(options);
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) return left.length === right.length && left.every((entry, index) => deepEqual(entry, right[index]));
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    const leftEntries = Object.entries(left as Record<string, unknown>);
    const rightKeys = Object.keys(right as Record<string, unknown>);
    return leftEntries.length === rightKeys.length && leftEntries.every(([key, value]) => Object.hasOwn(right, key) && deepEqual(value, (right as Record<string, unknown>)[key]));
  }
  return false;
}
