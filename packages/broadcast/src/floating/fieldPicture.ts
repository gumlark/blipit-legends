import { theme } from "@shared/theme";

import { BAR, type Size } from "./drawFloatingFrame";

/** The ballpark stays as it is all game long. The bases, players and ball are drawn over it. */
const PARK = "[data-detail=stands]";
/** Set by classes on the page, which a drawing on its own knows nothing of. */
const FROM_CLASSES = ["color", "fill", "stroke"] as const;

const surface = () => {
  const canvas = document.createElement("canvas");
  // Drawn by the processor: a graphics card gets nothing out of a few circles and lines.
  return { canvas, context: canvas.getContext("2d", { willReadFrequently: true }) };
};

const fit = (canvas: HTMLCanvasElement, { width, height }: Size) => {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
};

/** One layer of the drawing as a picture, made again only when it has changed. */
const createLayer = () => {
  const { canvas, context } = surface();
  let loading = false;
  let last = "";
  return {
    canvas,
    /** `key` says what the drawing shows. One that comes while a picture loads waits its turn. */
    update: (key: string, drawing: () => string, size: Size) => {
      if (loading || key === last) return;
      last = key;
      loading = true;
      const image = new Image();
      image.onload = () => {
        loading = false;
        fit(canvas, size);
        context?.clearRect(0, 0, size.width, size.height);
        context?.drawImage(image, 0, 0, size.width, size.height);
      };
      image.onerror = () => {
        loading = false;
        last = "";
      };
      image.src = `data:image/svg+xml,${encodeURIComponent(drawing())}`;
    },
  };
};

const copyOf = (part: Element): Node => {
  const copy = part.cloneNode(true) as Element;
  const originals = [part, ...part.querySelectorAll("*")];
  [copy, ...copy.querySelectorAll("*")].forEach((element, i) => {
    if (!element.hasAttribute("class")) return;
    const style = getComputedStyle(originals[i]!);
    for (const name of FROM_CLASSES) {
      const value = style.getPropertyValue(name);
      if (value) element.setAttribute(name, value);
    }
    element.removeAttribute("class");
  });
  return copy;
};

const drawingOf = (field: SVGSVGElement, parts: Element[], { width, height }: Size): string => {
  const svg = field.cloneNode(false) as SVGSVGElement;
  svg.removeAttribute("class");
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.append(...parts.map(copyOf));
  return new XMLSerializer().serializeToString(svg);
};

/**
 * Radio's field as a picture for the floating window, which shows a canvas. It copies the drawing
 * on the page, so the two can't differ. A layer may be one tick late, since pictures load.
 */
export const createFieldPicture = () => {
  const { canvas, context } = surface();
  const park = createLayer();
  const players = createLayer();
  return {
    draw: (
      field: SVGSVGElement | null | undefined,
      size: Size,
      /** Words lie across the top, as the score does across the bottom. */
      hasNotice: boolean,
    ): HTMLCanvasElement => {
      if (!field || !context) return canvas;
      fit(canvas, size);
      const top = hasNotice ? BAR : 0;
      const room = { width: size.width, height: size.height - BAR - top };
      const parts = [...field.children];
      const shape = `${room.width} ${room.height} ${field.getAttribute("viewBox")}`;
      const ground = parts.filter((part) => part.matches(PARK));
      park.update(shape, () => drawingOf(field, ground, room), room);
      const moving = parts.filter((part) => !part.matches(PARK));
      const markup = moving.map((part) => part.outerHTML).join("");
      players.update(shape + markup, () => drawingOf(field, moving, room), room);
      context.fillStyle = theme.colors.bgVoid;
      context.fillRect(0, 0, size.width, size.height);
      for (const layer of [park, players]) {
        context.drawImage(layer.canvas, 0, top, room.width, room.height);
      }
      return canvas;
    },
  };
};
