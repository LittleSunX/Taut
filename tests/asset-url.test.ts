import { describe, expect, it } from "vitest";
import {
  isRelativeAssetSrc,
  normalizeRelativeAssetPath,
  resolveAssetUrl,
} from "@/services/asset-url";

describe("asset-url cross-platform protocol mapper", () => {
  it("identifies relative vs external/data URLs accurately", () => {
    expect(isRelativeAssetSrc("./assets/demo.png")).toBe(true);
    expect(isRelativeAssetSrc("assets/demo.png")).toBe(true);
    expect(isRelativeAssetSrc("images/截图 01.png")).toBe(true);

    expect(isRelativeAssetSrc("https://example.com/a.png")).toBe(false);
    expect(isRelativeAssetSrc("http://localhost:1420/a.png")).toBe(false);
    expect(isRelativeAssetSrc("data:image/png;base64,AAAA")).toBe(false);
    expect(isRelativeAssetSrc("blob:http://localhost/123")).toBe(false);
    expect(isRelativeAssetSrc("taut-img://localhost/tok-1/a.png")).toBe(false);
    expect(isRelativeAssetSrc("#heading-anchor")).toBe(false);
    expect(isRelativeAssetSrc("")).toBe(false);
  });

  it("normalizes relative paths across slash styles", () => {
    expect(normalizeRelativeAssetPath("./assets/taut-spike.svg")).toBe("assets/taut-spike.svg");
    expect(normalizeRelativeAssetPath(".\\assets\\sub\\img.png")).toBe("assets/sub/img.png");
    expect(normalizeRelativeAssetPath("/assets/img.png")).toBe("assets/img.png");
  });

  it("maps Windows URLs to http://taut-img.localhost/ for WebView2", () => {
    expect(resolveAssetUrl("./assets/taut-spike.svg", "tok-1", "windows")).toBe(
      "http://taut-img.localhost/tok-1/assets/taut-spike.svg",
    );
    expect(resolveAssetUrl("assets/测试 图片.png", "tok-1", "windows")).toBe(
      "http://taut-img.localhost/tok-1/assets/%E6%B5%8B%E8%AF%95%20%E5%9B%BE%E7%89%87.png",
    );
  });

  it("maps macOS and Linux URLs to taut-img://localhost/", () => {
    expect(resolveAssetUrl("./assets/taut-spike.svg", "tok-2", "macos")).toBe(
      "taut-img://localhost/tok-2/assets/taut-spike.svg",
    );
    expect(resolveAssetUrl("./assets/taut-spike.svg", "tok-2", "linux")).toBe(
      "taut-img://localhost/tok-2/assets/taut-spike.svg",
    );
  });

  it("leaves external URLs and missing tokens untouched", () => {
    expect(resolveAssetUrl("https://cdn.example.com/a.png", "tok-1", "windows")).toBe(
      "https://cdn.example.com/a.png",
    );
    expect(resolveAssetUrl("./assets/a.png", null, "windows")).toBe("./assets/a.png");
    expect(resolveAssetUrl("./assets/a.png", "tok-1", "web")).toBe("./assets/a.png");
  });

  it("avoids double-encoding percent-encoded relative paths and strips query/hash suffixes", () => {
    expect(resolveAssetUrl("./assets/%E6%B5%8B%E8%AF%95%2001.png", "tok-1", "windows")).toBe(
      "http://taut-img.localhost/tok-1/assets/%E6%B5%8B%E8%AF%95%2001.png",
    );

    expect(resolveAssetUrl("./assets/my%20photo.png?v=2#dark", "tok-1", "macos")).toBe(
      "taut-img://localhost/tok-1/assets/my%20photo.png",
    );

    // Malformed percent sequences should never throw URIError
    expect(resolveAssetUrl("./assets/100%_done.png", "tok-1", "windows")).toBe(
      "http://taut-img.localhost/tok-1/assets/100%25_done.png",
    );
  });
});
