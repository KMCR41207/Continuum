import { useEffect, type RefObject } from "react";

/** Optional animation bundle: the static layout remains usable if it cannot load. */
export function useEditorialMotion(
  root: RefObject<HTMLElement | null>,
  route: string,
  reduced: boolean,
) {
  useEffect(() => {
    if (reduced || !root.current) return;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    let observer: MutationObserver | undefined;
    void import("./editorialMotion")
      .then(({ mountEditorialMotion }) => {
        const element = root.current;
        if (cancelled || !element) return;
        const mount = () => {
          if (cancelled || element.querySelector("main .page-loading")) return;
          observer?.disconnect();
          dispose = mountEditorialMotion(element);
        };
        observer = new MutationObserver(mount);
        observer.observe(element.querySelector("main") || element, {
          childList: true,
          subtree: true,
        });
        mount();
      })
      .catch(() => {
        /* Fully visible static layout is the fallback. */
      });
    return () => {
      cancelled = true;
      observer?.disconnect();
      dispose?.();
    };
  }, [root, route, reduced]);
}
