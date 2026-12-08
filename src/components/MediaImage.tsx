import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { resolveImage } from "../utils/mediaStore";

export function MediaImage({ source, alt, ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & { source: string }) {
  const [resolved, setResolved] = useState<{ source: string; url?: string }>();
  useEffect(() => {
    let current = true;
    void resolveImage(source).then(
      (url) => { if (current) setResolved({ source, url }); },
      () => { if (current) setResolved({ source }); },
    );
    return () => { current = false; };
  }, [source]);
  if (resolved?.source !== source) return null;
  return resolved.url
    ? <img {...props} src={resolved.url} alt={alt} onError={() => setResolved({ source })} />
    : <span role="status" className="text-xs text-rose-700">{alt || "图片"}无法读取</span>;
}
