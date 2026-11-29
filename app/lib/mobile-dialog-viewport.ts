/** Follow the visual viewport: iOS keyboards resize and pan it independently of the layout. */
export function followDialogViewport(
  dialog: HTMLElement,
  backdrop: HTMLElement,
  browser: Window = window,
  activeElement: () => Element | null = () => document.activeElement,
) {
  const viewport = browser.visualViewport;
  const media = browser.matchMedia('(max-width: 800px)');
  const previous = {top: backdrop.style.top, height: backdrop.style.height, bottom: backdrop.style.bottom};
  let frame = 0;
  const restore = () => Object.assign(backdrop.style, previous);
  const update = () => {
    if (!media.matches) { restore(); return; }
    const height = viewport?.height ?? browser.innerHeight;
    backdrop.style.top = `${viewport?.offsetTop ?? 0}px`;
    backdrop.style.height = `${height}px`;
    backdrop.style.bottom = 'auto';
    dialog.style.setProperty('--budget-dialog-height', `${height}px`);
    browser.cancelAnimationFrame(frame);
    frame = browser.requestAnimationFrame(() => {
      const field = activeElement();
      if (field && dialog.contains(field)) field.scrollIntoView({block:'nearest',behavior:'instant'});
    });
  };
  update();
  viewport?.addEventListener('resize', update);
  viewport?.addEventListener('scroll', update);
  media.addEventListener('change', update);
  return () => {
    browser.cancelAnimationFrame(frame);
    viewport?.removeEventListener('resize', update);
    viewport?.removeEventListener('scroll', update);
    media.removeEventListener('change', update);
    restore();
    dialog.style.removeProperty('--budget-dialog-height');
  };
}
