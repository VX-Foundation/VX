import { pwa, onPWAInstallability } from '@vx-foundation/pwa/client';

export function bindInstallButton(button: HTMLButtonElement): () => void {
  const render = () => {
    button.disabled = !pwa.installable;
    button.hidden = pwa.installed || pwa.standalone || pwa.unsupported;
  };

  const unsubscribe = onPWAInstallability(render);
  render();

  const onClick = async () => {
    const result = await pwa.install();
    if (result.status === 'failed') console.error(result.error);
    render();
  };

  button.addEventListener('click', onClick);
  return () => {
    unsubscribe();
    button.removeEventListener('click', onClick);
  };
}
