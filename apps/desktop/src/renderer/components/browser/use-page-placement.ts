import { useEffect, useRef } from "react";

const dialogs = "[role=dialog], [role=alertdialog]";
const menus = "[data-radix-popper-content-wrapper]";

function overlaps(a: DOMRect, b: DOMRect) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * Keeps the real page, which is drawn on top of the window, exactly over the
 * returned ref. It is taken away while a dialog or menu needs the space.
 */
export function usePagePlacement(visible: boolean) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || !visible) return;
    let last = "";

    const place = () => {
      const box = element.getBoundingClientRect();
      const covered =
        document.querySelector(dialogs) !== null ||
        [...document.querySelectorAll(menus)].some((menu) =>
          overlaps(menu.getBoundingClientRect(), box)
        );
      const bounds =
        covered || box.width === 0
          ? null
          : { x: box.x, y: box.y, width: box.width, height: box.height };
      const next = JSON.stringify(bounds);
      if (next === last) return;
      last = next;
      void window.glass.setBrowserBounds(bounds);
    };

    place();
    const resize = new ResizeObserver(place);
    resize.observe(element);
    // Dialogs and menus are added straight to the body.
    const mutations = new MutationObserver(() => requestAnimationFrame(place));
    mutations.observe(document.body, { childList: true });
    window.addEventListener("resize", place);

    return () => {
      resize.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", place);
      void window.glass.setBrowserBounds(null);
    };
  }, [visible]);

  return ref;
}
