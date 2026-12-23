/**
 * Compiler registry assembled from generated per-widget contracts.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { CompilerWidgetDefinition } from './contracts.js';
import { definition as AccordionDefinition } from './definitions/Accordion.js';
import { definition as AudioDefinition } from './definitions/Audio.js';
import { definition as AvatarDefinition } from './definitions/Avatar.js';
import { definition as BadgeDefinition } from './definitions/Badge.js';
import { definition as BreadcrumbDefinition } from './definitions/Breadcrumb.js';
import { definition as ButtonDefinition } from './definitions/Button.js';
import { definition as CanvasDefinition } from './definitions/Canvas.js';
import { definition as CheckboxDefinition } from './definitions/Checkbox.js';
import { definition as ComboboxDefinition } from './definitions/Combobox.js';
import { definition as DataTableDefinition } from './definitions/DataTable.js';
import { definition as DatePickerDefinition } from './definitions/DatePicker.js';
import { definition as DividerDefinition } from './definitions/Divider.js';
import { definition as DrawerDefinition } from './definitions/Drawer.js';
import { definition as ErrorSummaryDefinition } from './definitions/ErrorSummary.js';
import { definition as ExternalDefinition } from './definitions/External.js';
import { definition as FieldErrorDefinition } from './definitions/FieldError.js';
import { definition as FieldGroupDefinition } from './definitions/FieldGroup.js';
import { definition as FileUploadDefinition } from './definitions/FileUpload.js';
import { definition as FormDefinition } from './definitions/Form.js';
import { definition as FormErrorDefinition } from './definitions/FormError.js';
import { definition as IFrameDefinition } from './definitions/IFrame.js';
import { definition as ImageDefinition } from './definitions/Image.js';
import { definition as InputDefinition } from './definitions/Input.js';
import { definition as LinkDefinition } from './definitions/Link.js';
import { definition as ListDefinition } from './definitions/List.js';
import { definition as ModalDefinition } from './definitions/Modal.js';
import { definition as PopoverDefinition } from './definitions/Popover.js';
import { definition as ProgressBarDefinition } from './definitions/ProgressBar.js';
import { definition as RadioDefinition } from './definitions/Radio.js';
import { definition as ScrollViewDefinition } from './definitions/ScrollView.js';
import { definition as SelectDefinition } from './definitions/Select.js';
import { definition as SkeletonDefinition } from './definitions/Skeleton.js';
import { definition as SliderDefinition } from './definitions/Slider.js';
import { definition as SpinnerDefinition } from './definitions/Spinner.js';
import { definition as SwitchDefinition } from './definitions/Switch.js';
import { definition as TabsDefinition } from './definitions/Tabs.js';
import { definition as TextDefinition } from './definitions/Text.js';
import { definition as TextAreaDefinition } from './definitions/TextArea.js';
import { definition as TitleDefinition } from './definitions/Title.js';
import { definition as ToastDefinition } from './definitions/Toast.js';
import { definition as TooltipDefinition } from './definitions/Tooltip.js';
import { definition as VideoDefinition } from './definitions/Video.js';
import { definition as ViewDefinition } from './definitions/View.js';
import { definition as VirtualListDefinition } from './definitions/VirtualList.js';

export const PRIMITIVE_NAMES = [
    "Accordion",
    "Audio",
    "Avatar",
    "Badge",
    "Breadcrumb",
    "Button",
    "Canvas",
    "Checkbox",
    "Combobox",
    "DataTable",
    "DatePicker",
    "Divider",
    "Drawer",
    "ErrorSummary",
    "External",
    "FieldError",
    "FieldGroup",
    "FileUpload",
    "Form",
    "FormError",
    "IFrame",
    "Image",
    "Input",
    "Link",
    "List",
    "Modal",
    "Popover",
    "ProgressBar",
    "Radio",
    "ScrollView",
    "Select",
    "Skeleton",
    "Slider",
    "Spinner",
    "Switch",
    "Tabs",
    "Text",
    "TextArea",
    "Title",
    "Toast",
    "Tooltip",
    "Video",
    "View",
    "VirtualList"
  ] as const;
export type PrimitiveName = typeof PRIMITIVE_NAMES[number];
export const WIDGET_REGISTRY: Readonly<Record<PrimitiveName, CompilerWidgetDefinition>> = Object.freeze({
  Accordion: AccordionDefinition,
  Audio: AudioDefinition,
  Avatar: AvatarDefinition,
  Badge: BadgeDefinition,
  Breadcrumb: BreadcrumbDefinition,
  Button: ButtonDefinition,
  Canvas: CanvasDefinition,
  Checkbox: CheckboxDefinition,
  Combobox: ComboboxDefinition,
  DataTable: DataTableDefinition,
  DatePicker: DatePickerDefinition,
  Divider: DividerDefinition,
  Drawer: DrawerDefinition,
  ErrorSummary: ErrorSummaryDefinition,
  External: ExternalDefinition,
  FieldError: FieldErrorDefinition,
  FieldGroup: FieldGroupDefinition,
  FileUpload: FileUploadDefinition,
  Form: FormDefinition,
  FormError: FormErrorDefinition,
  IFrame: IFrameDefinition,
  Image: ImageDefinition,
  Input: InputDefinition,
  Link: LinkDefinition,
  List: ListDefinition,
  Modal: ModalDefinition,
  Popover: PopoverDefinition,
  ProgressBar: ProgressBarDefinition,
  Radio: RadioDefinition,
  ScrollView: ScrollViewDefinition,
  Select: SelectDefinition,
  Skeleton: SkeletonDefinition,
  Slider: SliderDefinition,
  Spinner: SpinnerDefinition,
  Switch: SwitchDefinition,
  Tabs: TabsDefinition,
  Text: TextDefinition,
  TextArea: TextAreaDefinition,
  Title: TitleDefinition,
  Toast: ToastDefinition,
  Tooltip: TooltipDefinition,
  Video: VideoDefinition,
  View: ViewDefinition,
  VirtualList: VirtualListDefinition,
});
export const PRIMITIVE_SOURCES: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(PRIMITIVE_NAMES.map((name) => [name, WIDGET_REGISTRY[name].contractSource]))
);

/**
 * Widgets that have an internal structure. Their complete source is compiled as a component wherever the
 * widget is used; inside that source, the widget's own name is the native element it is built on.
 */
export const COMPOSITE_WIDGET_SOURCES: Readonly<Record<string, string>> = Object.freeze({
    "Accordion": "#script\n  prop title: String = \"\"\n  prop expanded: Bool = false\n\n  output onToggle: Void\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action toggle() {\n    emit(\"onToggle\")\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @accordionCard {\n    dataExpanded: expanded\n\n    Button(title) @accordionHeader {\n      ariaExpanded: expanded\n      click => toggle()\n    }\n\n    if expanded {\n      View @accordionBody {\n        role: \"region\"\n        ariaLabel: title\n\n        Content(default)\n      }\n    }\n  }\n\n  @accordionCard {\n    flow: vertical\n    surface: steel-900\n    border: steel-800\n    corner: lg\n    inset: md\n  }\n\n  @accordionHeader {\n    flow: horizontal\n    content: space-between\n    items: center\n    width: fill\n    surface: transparent\n    tone: cloud-50\n  }\n\n  @accordionBody {\n    flow: vertical\n    inset: md\n    tone: cloud-200\n  }\n#end view\n",
    "Avatar": "#script\n  prop name: String = \"User\"\n  prop src: String = \"\"\n  prop size: String = \"md\"\n\n  derive dimension: String = size == \"sm\" ? \"24px\" : size == \"lg\" ? \"56px\" : size == \"xl\" ? \"72px\" : \"40px\"\n\n  part root: container\n  forward attributes\n  forward class\n#end script\n\n#view\n  View @forward @part(name: root) @avatarWrapper {\n    width: dimension\n    height: dimension\n    dataSize: size\n\n    if src != \"\" {\n      Image @avatarImage {\n        src: src\n        alt: name\n      }\n    } else {\n      Text(name.slice(0, 2).toUpperCase()) @avatarInitials {\n        ariaLabel: name\n      }\n    }\n  }\n\n  @avatarWrapper {\n    flow: horizontal\n    items: center\n    content: center\n    corner: round\n    surface: steel-800\n    border: steel-700\n  }\n\n  @avatarImage {\n    corner: round\n  }\n\n  @avatarInitials {\n    tone: cloud-50\n  }\n#end view\n",
    "Badge": "#script\n  prop label: String = \"\"\n  prop variant: String = \"default\"\n\n  part root: container\n  forward attributes\n  forward class\n#end script\n\n#view\n  View @forward @part(name: root) @badgeWrapper {\n    dataVariant: variant\n\n    Text(label) @badgeLabel\n  }\n\n  @badgeWrapper {\n    flow: horizontal\n    items: center\n    content: center\n    inset: badge\n    corner: pill\n    surface: sapphire-900\n    border: sapphire-800\n  }\n\n  @badgeLabel {\n    tone: sapphire-100\n  }\n#end view\n",
    "Breadcrumb": "#script\n  prop separator: String = \"/\"\n\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n#end script\n\n#view\n  View @forward @part(name: root) @breadcrumbPath {\n    role: \"navigation\"\n    ariaLabel: \"Breadcrumb\"\n    dataSeparator: separator\n\n    Content(default)\n  }\n\n  @breadcrumbPath {\n    flow: horizontal\n    items: center\n    gap: sm\n    tone: cloud-400\n  }\n#end view\n",
    "Combobox": "#script\n  prop value: Optional<String>\n  prop placeholder: String = \"Search...\"\n  prop options: List<Any> = []\n  prop open: Bool = false\n  prop disabled: Bool = false\n  prop required: Bool = false\n  prop ariaLabel: String = \"Combobox\"\n\n  output onChange: String\n  output onSearch: String\n  output onOpenChange: Bool\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action search(text: String) {\n    emit(\"onSearch\", text)\n    if !open {\n      emit(\"onOpenChange\", true)\n    }\n  }\n\n  action openList() {\n    if !open && !disabled {\n      emit(\"onOpenChange\", true)\n    }\n  }\n\n  action choose(next: String) {\n    emit(\"onChange\", next)\n    emit(\"onOpenChange\", false)\n  }\n\n  action handleKey(key: String) {\n    if key == \"Escape\" && open {\n      emit(\"onOpenChange\", false)\n    }\n    if key == \"ArrowDown\" && !open && !disabled {\n      emit(\"onOpenChange\", true)\n    }\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @comboboxWrapper {\n    Input @comboboxInput {\n      role: \"combobox\"\n      value: value\n      placeholder: placeholder\n      ariaLabel: ariaLabel\n      ariaExpanded: open\n      ariaAutocomplete: \"list\"\n      disabled: disabled\n      required: required\n      autoComplete: \"off\"\n      change => search($event)\n      focus => openList()\n      keyDown => handleKey($event)\n    }\n\n    if open {\n      View @comboboxDropdown {\n        role: \"listbox\"\n        ariaLabel: ariaLabel\n\n        for option in options keyed(String(option.value ?? option)) {\n          Button(String(option.label ?? option.value ?? option)) @comboboxOption {\n            role: \"option\"\n            ariaSelected: String(option.value ?? option) == value\n            click => choose(String(option.value ?? option))\n          }\n        }\n\n        Content(default)\n      }\n    }\n  }\n\n  @comboboxWrapper {\n    flow: vertical\n    width: fill\n  }\n\n  @comboboxInput {\n    surface: steel-900\n    border: steel-800\n    tone: cloud-100\n    corner: md\n    inset: sm\n  }\n\n  @comboboxDropdown {\n    flow: vertical\n    surface: steel-900\n    border: steel-800\n    corner: md\n    elevation: md\n    z: overlay\n    inset: sm\n    gap: xs\n  }\n\n  @comboboxOption {\n    flow: horizontal\n    content: start\n    width: fill\n    surface: transparent\n    tone: cloud-100\n    corner: sm\n    when hover {\n      surface: steel-800\n    }\n  }\n#end view\n",
    "DataTable": "#script\n  prop items: List<Any> = []\n  prop page: Number = 1\n  prop pageSize: Number = 10\n  prop totalItems: Optional<Number>\n  prop sortBy: Optional<String>\n  prop sortDirection: String = \"asc\"\n  prop ariaLabel: String = \"Data Table\"\n  prop emptyMessage: String = \"No records found\"\n\n  derive total: Number = totalItems ?? items.length\n  derive pageCount: Number = Math.max(1, Math.ceil(total / Math.max(1, pageSize)))\n\n  output onPageChange: Number\n  output onSortChange: String\n  output onRowClick: Any\n  content default: optional\n  content header: optional\n  content pagination: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action nextPage() {\n    if page < pageCount {\n      emit(\"onPageChange\", page + 1)\n    }\n  }\n\n  action prevPage() {\n    if page > 1 {\n      emit(\"onPageChange\", page - 1)\n    }\n  }\n\n  action sort(column: String) {\n    emit(\"onSortChange\", column)\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @tableContainer {\n    role: \"region\"\n    ariaLabel: ariaLabel\n    dataSortBy: sortBy\n    dataSortDirection: sortDirection\n\n    View @tableHeader {\n      Content(header)\n    }\n\n    View @tableBody {\n      if total == 0 {\n        Text(emptyMessage) @tableEmpty\n      } else {\n        Content(default)\n      }\n    }\n\n    View @tablePagination {\n      Content(pagination)\n\n      View @paginationControls {\n        Button(\"Previous\") @prevBtn {\n          disabled: page <= 1\n          click => prevPage()\n        }\n        Text(\"Page \" + String(page) + \" of \" + String(pageCount)) @pageIndicator\n        Button(\"Next\") @nextBtn {\n          disabled: page >= pageCount\n          click => nextPage()\n        }\n      }\n    }\n  }\n\n  @tableContainer {\n    flow: vertical\n    width: fill\n    surface: steel-900\n    border: steel-800\n    corner: lg\n    inset: md\n    gap: md\n  }\n\n  @tableHeader {\n    flow: horizontal\n    content: space-between\n    items: center\n    borderBottom: steel-800\n    inset: sm\n  }\n\n  @tableBody {\n    flow: vertical\n    width: fill\n  }\n\n  @tablePagination {\n    flow: horizontal\n    content: space-between\n    items: center\n    borderTop: steel-800\n    inset: sm\n  }\n\n  @paginationControls {\n    flow: horizontal\n    items: center\n    gap: sm\n  }\n\n  @prevBtn {\n    surface: steel-800\n    tone: cloud-100\n  }\n\n  @pageIndicator {\n    tone: cloud-400\n  }\n\n  @nextBtn {\n    surface: steel-800\n    tone: cloud-100\n  }\n\n  @tableEmpty {\n    tone: cloud-400\n  }\n#end view\n",
    "DatePicker": "#script\n  prop field: Optional<String>\n  prop value: String = \"\"\n  prop placeholder: String = \"Select date...\"\n  prop label: String = \"Select date\"\n\n  output onChange: String\n  part root: control\n  forward attributes\n  forward class\n\n  action notifyChange(nextValue: String) {\n    emit(\"onChange\", nextValue)\n  }\n#end script\n\n#view\n  Input @forward @part(name: root) @dateInput {\n    value: value\n    placeholder: placeholder\n    ariaLabel: label\n    type: \"date\"\n    change => notifyChange($event)\n  }\n\n  @dateInput {\n    surface: steel-900\n    border: steel-800\n    tone: cloud-50\n    corner: md\n    inset: control.md\n  }\n#end view\n",
    "Drawer": "#script\n  prop open: Bool = false\n  prop title: String = \"\"\n  prop side: String = \"right\"\n\n  output onClose: Void\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action close() {\n    emit(\"onClose\")\n  }\n\n  action closeFromOverlay(native: Any) {\n    if native.target == native.currentTarget {\n      emit(\"onClose\")\n    }\n  }\n\n  action closeOnEscape(key: String) {\n    if key == \"Escape\" {\n      emit(\"onClose\")\n    }\n  }\n#end script\n\n#view\n  if open {\n    View @drawerOverlay {\n      justify: side == \"left\" ? \"start\" : \"end\"\n      dataSide: side\n      click => closeFromOverlay($nativeEvent)\n      keyDown => closeOnEscape($event)\n\n      Drawer @forward @part(name: root) @drawerPanel {\n        role: \"dialog\"\n        ariaModal: true\n        ariaLabel: title\n        tabIndex: -1\n\n        View @drawerHeader {\n          Title(title) @drawerTitle {\n            level: 2\n          }\n          Button(\"✕\") @closeBtn {\n            ariaLabel: \"Close\"\n            click => close()\n          }\n        }\n\n        View @drawerBody {\n          Content(default)\n        }\n      }\n    }\n  }\n\n  @drawerOverlay {\n    flow: horizontal\n    content: end\n    surface: rock-950\n    z: modal\n  }\n\n  @drawerPanel {\n    flow: vertical\n    gap: md\n    inset: xl\n    surface: steel-900\n    border: steel-800\n    height: fill\n    width: dialog\n    elevation: lg\n  }\n\n  @drawerHeader {\n    flow: horizontal\n    content: space-between\n    items: center\n  }\n\n  @drawerTitle {\n    tone: cloud-50\n  }\n\n  @closeBtn {\n    surface: transparent\n    tone: cloud-400\n    when hover {\n      tone: cloud-50\n    }\n  }\n\n  @drawerBody {\n    flow: vertical\n    gap: md\n    tone: cloud-200\n  }\n#end view\n",
    "FileUpload": "#script\n  prop field: Optional<String>\n  prop accept: String = \"*/*\"\n  prop label: String = \"Drag and drop files here, or click to browse\"\n\n  output onSelect: Void\n  part root: container\n  forward attributes\n  forward class\n\n  action selectFiles() {\n    emit(\"onSelect\")\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @uploadZone {\n    Text(label) @uploadLabel\n\n    Input @fileInput {\n      type: \"file\"\n      accept: accept\n      ariaLabel: label\n      change => selectFiles()\n    }\n  }\n\n  @uploadZone {\n    flow: vertical\n    items: center\n    content: center\n    inset: xl\n    corner: lg\n    surface: steel-900\n    border: steel-700\n    borderStyle: dashed\n  }\n\n  @uploadLabel {\n    tone: cloud-300\n  }\n\n  @fileInput {\n    opacity: hidden\n  }\n#end view\n",
    "Modal": "#script\n  prop open: Bool = false\n  prop title: String = \"\"\n  prop closeable: Bool = true\n  prop dismissOnBackdrop: Bool = true\n  prop dismissOnEscape: Bool = true\n  prop ariaLabel: Optional<String>\n  prop ariaDescribedBy: Optional<String>\n  prop slot: String = \"modal\"\n\n  output onClose: Void\n  content default: optional\n  content header: optional\n  content footer: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action close() {\n    emit(\"onClose\")\n  }\n#end script\n\n#view\n  if open {\n    Modal @forward @part(name: root) @modalCard {\n      open: open\n      ariaLabel: ariaLabel ?? title\n      ariaDescribedBy: ariaDescribedBy\n      dismissOnBackdrop: dismissOnBackdrop\n      dismissOnEscape: dismissOnEscape\n      dataSlot: slot\n      onClose => close()\n\n      View @modalHeader {\n        Content(header)\n        if title != \"\" {\n          Title(title) @modalTitle {\n            level: 2\n          }\n        }\n        if closeable {\n          Button(\"✕\") @closeButton {\n            ariaLabel: \"Close\"\n            click => close()\n          }\n        }\n      }\n\n      View @modalBody {\n        Content(default)\n      }\n\n      View @modalFooter {\n        Content(footer)\n      }\n    }\n  }\n\n  @modalCard {\n    surface: steel-900\n    border: steel-800\n    corner: xl\n    elevation: lg\n    width: dialog\n    flow: vertical\n    gap: md\n    inset: lg\n  }\n\n  @modalHeader {\n    flow: horizontal\n    content: space-between\n    items: center\n  }\n\n  @modalTitle {\n    tone: cloud-50\n  }\n\n  @closeButton {\n    surface: transparent\n    tone: cloud-400\n    when hover {\n      tone: cloud-50\n      surface: steel-800\n    }\n  }\n\n  @modalBody {\n    flow: vertical\n    gap: md\n    tone: cloud-200\n  }\n\n  @modalFooter {\n    flow: horizontal\n    content: end\n    gap: sm\n  }\n#end view\n",
    "Popover": "#script\n  prop open: Bool = false\n  prop placement: String = \"bottom-start\"\n  prop dismissOnEscape: Bool = true\n  prop ariaLabel: Optional<String>\n\n  output onClose: Void\n  output onOpen: Void\n  content default: optional\n  content trigger: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action close() {\n    emit(\"onClose\")\n  }\n\n  action toggle() {\n    if open {\n      emit(\"onClose\")\n    } else {\n      emit(\"onOpen\")\n    }\n  }\n\n  action closeOnEscape(key: String) {\n    if key == \"Escape\" && open && dismissOnEscape {\n      emit(\"onClose\")\n    }\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @popoverWrapper {\n    dataPlacement: placement\n    keyDown => closeOnEscape($event)\n\n    View @popoverTrigger {\n      ariaExpanded: open\n      click => toggle()\n      Content(trigger)\n    }\n\n    if open {\n      Popover @popoverPanel {\n        role: \"dialog\"\n        ariaLabel: ariaLabel\n\n        Content(default)\n      }\n    }\n  }\n\n  @popoverWrapper {\n    display: inline-flex\n    stack: true\n  }\n\n  @popoverTrigger {\n    flow: horizontal\n  }\n\n  @popoverPanel {\n    flow: vertical\n    inset: md\n    corner: lg\n    surface: steel-900\n    border: steel-800\n    elevation: md\n    z: overlay\n  }\n#end view\n",
    "Skeleton": "#script\n  prop width: String = \"fill\"\n  prop height: String = \"md\"\n\n  derive boxWidth: String = width == \"fill\" ? \"100%\" : width\n  derive boxHeight: String = height == \"sm\" ? \"12px\" : height == \"md\" ? \"20px\" : height == \"lg\" ? \"32px\" : height\n\n  part root: container\n  forward attributes\n  forward class\n#end script\n\n#view\n  View @forward @part(name: root) @skeletonBox {\n    ariaHidden: true\n    width: boxWidth\n    height: boxHeight\n  }\n\n  @skeletonBox {\n    surface: steel-800\n    corner: md\n    motion: smooth\n    opacity: loading\n  }\n#end view\n",
    "Spinner": "#script\n  prop size: String = \"md\"\n\n  derive dimension: String = size == \"sm\" ? \"16px\" : size == \"lg\" ? \"40px\" : \"24px\"\n\n  part root: container\n  forward attributes\n  forward class\n#end script\n\n#view\n  View @forward @part(name: root) @spinnerRing {\n    role: \"status\"\n    ariaLabel: \"Loading\"\n    width: dimension\n    height: dimension\n    dataSize: size\n  }\n\n  @spinnerRing {\n    corner: round\n    border: steel-700\n    borderTop: cherry-500\n    motion: smooth\n  }\n#end view\n",
    "Tabs": "#script\n  prop activeTab: String = \"\"\n  prop orientation: String = \"horizontal\"\n  prop ariaLabel: Optional<String>\n\n  output onTabChange: String\n  content default: optional\n  content panels: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action selectTab(id: String) {\n    emit(\"onTabChange\", id)\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @tabsWrapper {\n    layout: orientation == \"vertical\" ? \"row\" : \"column\"\n    dataOrientation: orientation\n    dataActiveTab: activeTab\n\n    View @tabsHeader {\n      role: \"tablist\"\n      ariaLabel: ariaLabel\n      ariaOrientation: orientation\n      layout: orientation == \"vertical\" ? \"column\" : \"row\"\n\n      Content(default)\n    }\n\n    View @tabsPanels {\n      Content(panels)\n    }\n  }\n\n  @tabsWrapper {\n    flow: vertical\n    gap: md\n  }\n\n  @tabsHeader {\n    flow: horizontal\n    gap: sm\n    borderBottom: steel-800\n    inset: sm\n  }\n\n  @tabsPanels {\n    flow: vertical\n    tone: cloud-200\n  }\n#end view\n",
    "Toast": "#script\n  prop title: String = \"\"\n  prop message: String = \"\"\n  prop variant: String = \"info\"\n  prop visible: Bool = true\n  prop duration: Optional<Number> = 5000\n  prop dismissible: Bool = true\n  prop ariaLive: String = \"polite\"\n\n  state timer: Any = null\n\n  output onDismiss: Void\n  part root: container\n  forward attributes\n  forward class\n\n  action dismiss() {\n    emit(\"onDismiss\")\n  }\n\n  action schedule() {\n    if duration != null && duration > 0 {\n      timer = setTimeout(() => dismiss(), duration)\n    }\n  }\n\n  @mount\n    schedule()\n  @end mount\n\n  @unmount\n    clearTimeout(timer)\n  @end unmount\n#end script\n\n#view\n  if visible {\n    View @toastContainer {\n      View @forward @part(name: root) @toastCard {\n        role: ariaLive == \"assertive\" ? \"alert\" : \"status\"\n        ariaLive: ariaLive\n        ariaAtomic: true\n        dataVariant: variant\n\n        View @toastContent {\n          if title != \"\" {\n            Text(title) @toastTitle\n          }\n          if message != \"\" {\n            Text(message) @toastMessage\n          }\n        }\n\n        if dismissible {\n          Button(\"✕\") @dismissBtn {\n            ariaLabel: \"Dismiss\"\n            click => dismiss()\n          }\n        }\n      }\n    }\n  }\n\n  @toastContainer {\n    flow: horizontal\n    items: center\n    content: end\n    inset: md\n    z: toast\n  }\n\n  @toastCard {\n    flow: horizontal\n    items: center\n    content: space-between\n    gap: md\n    inset: md\n    corner: lg\n    elevation: md\n    surface: steel-900\n    border: steel-800\n  }\n\n  @toastContent {\n    flow: vertical\n    gap: xs\n  }\n\n  @toastTitle {\n    tone: cloud-50\n  }\n\n  @toastMessage {\n    tone: cloud-300\n  }\n\n  @dismissBtn {\n    surface: transparent\n    tone: cloud-400\n    when hover {\n      tone: cloud-50\n      surface: steel-800\n    }\n  }\n#end view\n",
    "Tooltip": "#script\n  prop contentText: String = \"\"\n  prop position: String = \"top\"\n\n  state shown: Bool = false\n\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action show() {\n    shown = true\n  }\n\n  action hide() {\n    shown = false\n  }\n\n  action hideOnEscape(key: String) {\n    if key == \"Escape\" {\n      shown = false\n    }\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @tooltipContainer {\n    dataPosition: position\n    mouseEnter => show()\n    mouseLeave => hide()\n    keyUp => show()\n    keyDown => hideOnEscape($event)\n\n    Content(default)\n\n    if shown && contentText != \"\" {\n      View @tooltipBubble {\n        role: \"tooltip\"\n\n        Text(contentText) @tooltipText\n      }\n    }\n  }\n\n  @tooltipContainer {\n    display: inline-flex\n    stack: true\n  }\n\n  @tooltipBubble {\n    inset: badge\n    corner: sm\n    surface: rock-950\n    border: steel-800\n    elevation: xs\n    z: toast\n  }\n\n  @tooltipText {\n    tone: cloud-50\n  }\n#end view\n",
    "VirtualList": "#script\n  prop itemHeight: Int = 40\n\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n#end script\n\n#view\n  ScrollView @forward @part(name: root) @virtualScroll {\n    dataItemHeight: itemHeight\n\n    Content(default)\n  }\n\n  @virtualScroll {\n    flow: vertical\n    height: fill\n    width: fill\n  }\n#end view\n"
  });
