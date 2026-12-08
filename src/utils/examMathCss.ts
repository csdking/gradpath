import stylesheet from "katex/dist/katex.min.css?raw";

// WKWebView can load packaged fonts through CSS, but its custom protocol does
// not support reading those URLs via fetch. Keep export-only bytes here.
const fonts = import.meta.glob<string>("/node_modules/katex/dist/fonts/*.woff2", {
  eager: true, exhaustive: true, import: "default", query: "?inline",
});
let bundled: string | undefined;

export function getExamMathCss() {
  return bundled ??= stylesheet.replace(/@font-face\{[^}]+\}/g, (face) => {
    const name = face.match(/url\(fonts\/([\w-]+\.woff2)\)/)?.[1];
    const src = name && fonts[`/node_modules/katex/dist/fonts/${name}`];
    const declaration = face.indexOf("src:");
    if (!src || !src.startsWith("data:font/woff2;base64,") || declaration < 0) {
      throw new Error("试卷公式字体缺失");
    }
    return `${face.slice(0, declaration)}src:url(${src}) format("woff2")}`;
  });
}
