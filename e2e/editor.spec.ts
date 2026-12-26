import { expect, test, type Page } from "@playwright/test";

const BADGE_SVG_DATA_URI =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="24"><rect width="120" height="24" rx="4" fill="#2563eb"/><text x="60" y="16" font-size="12" text-anchor="middle" fill="#ffffff">Taut Badge</text></svg>',
  );

function attachConsoleGuards(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

async function loadMarkdownViaSourceMode(page: Page, markdown: string) {
  // Switch to Source Mode (CodeMirror 6), replace document cleanly, then switch back to WYSIWYG.
  await page.keyboard.press("Control+/");
  const cmContent = page.locator(".cm-content");
  await expect(cmContent).toBeVisible();
  await cmContent.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(markdown);
  await page.keyboard.press("Control+/");
  await expect(page.locator(".ProseMirror")).toBeVisible();
}

test.describe("Taut core editor E2E regressions", () => {
  test("1. loads cleanly with 0 errors, titlebar a11y toggles, and Settings modal", async ({
    page,
  }) => {
    const errors = attachConsoleGuards(page);
    await page.goto("/");

    const editor = page.locator(".ProseMirror");
    await expect(editor).toBeVisible();
    await expect(editor).toContainText(/Taut/);

    const focusBtn = page.getByRole("button", { name: /Focus Mode|专注模式/i });
    const typewriterBtn = page.getByRole("button", { name: /Typewriter Mode|打字机模式/i });
    const sourceBtn = page.getByRole("button", { name: /Source Mode|源代码模式/i });
    const sidebarBtn = page.getByRole("button", { name: /Sidebar|侧边栏/i });

    await expect(focusBtn).toHaveAttribute("aria-pressed", "false");
    await focusBtn.click();
    await expect(focusBtn).toHaveAttribute("aria-pressed", "true");
    await focusBtn.click();
    await expect(focusBtn).toHaveAttribute("aria-pressed", "false");

    await expect(typewriterBtn).toHaveAttribute("aria-pressed", "false");
    await typewriterBtn.click();
    await expect(typewriterBtn).toHaveAttribute("aria-pressed", "true");
    await typewriterBtn.click();

    await expect(sourceBtn).toHaveAttribute("aria-pressed", "false");
    await expect(sidebarBtn).toHaveAttribute("aria-pressed", /true|false/);

    await page.keyboard.press("Control+,");
    const settingsDialog = page.getByRole("dialog", { name: /Preferences|偏好设置/i });
    await expect(settingsDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(settingsDialog).toBeHidden();

    expect(errors).toEqual([]);
  });

  test("2. Source Mode shortcuts do not collide with CodeMirror default keymap", async ({
    page,
  }) => {
    const errors = attachConsoleGuards(page);
    await page.goto("/");
    await expect(page.locator(".ProseMirror")).toBeVisible();

    await page.keyboard.press("Control+/");
    const cmContent = page.locator(".cm-content");
    await expect(cmContent).toBeVisible();
    await cmContent.click();
    await page.keyboard.press("Control+a");
    await page.keyboard.insertText("hello world");

    // Select "world" and press Ctrl+I -> wraps *world* instead of CodeMirror selectParentSyntax
    await page.keyboard.press("Control+Shift+ArrowLeft");
    await page.keyboard.press("Control+i");
    await expect(cmContent).toContainText("hello *world*");

    // Move to end and press Ctrl+Shift+K -> inserts fenced code block without deleting current line
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Control+Shift+K");
    await expect(cmContent).toContainText("hello *world*");
    await expect(cmContent).toContainText("```");

    // Toggle back to WYSIWYG and back to Source -> must NOT inject HTML comments <!-- -->
    await page.keyboard.press("Control+/");
    await expect(page.locator(".ProseMirror")).toBeVisible();
    await page.keyboard.press("Control+/");
    await expect(cmContent).toBeVisible();
    const rawSource = await cmContent.innerText();
    expect(rawSource).not.toContain("<!--");

    expect(errors).toEqual([]);
  });

  test("3. renders Markdown & centered HTML badge images and handles ImagePopover SVG clicks", async ({
    page,
  }) => {
    const errors = attachConsoleGuards(page);
    await page.goto("/");
    await expect(page.locator(".ProseMirror")).toBeVisible();

    const doc = [
      "Intro paragraph.",
      "",
      `![Demo Badge](${BADGE_SVG_DATA_URI})`,
      "",
      '<p align="center">',
      `  <img src="${BADGE_SVG_DATA_URI}" alt="B1" />`,
      `  <img src="${BADGE_SVG_DATA_URI}" alt="B2" />`,
      `  <img src="${BADGE_SVG_DATA_URI}" alt="B3" />`,
      "</p>",
      "",
    ].join("\n");

    await loadMarkdownViaSourceMode(page, doc);

    // Verify all 3 centered HTML badges sit on ONE horizontal row
    const badgeBoxes = await page.locator(".taut-raw-html img").evaluateAll((imgs) =>
      imgs.map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          naturalWidth: (el as HTMLImageElement).naturalWidth,
          top: rect.top,
          width: rect.width,
        };
      }),
    );
    expect(badgeBoxes.length).toBe(3);
    for (const box of badgeBoxes) {
      expect(box.naturalWidth).toBeGreaterThan(0);
      expect(box.width).toBeGreaterThan(0);
    }
    expect(Math.abs(badgeBoxes[0].top - badgeBoxes[2].top)).toBeLessThan(6);

    // Click Markdown image -> width preset 50% -> click Edit SVG -> save Alt -> click Delete SVG -> Ctrl+Z
    const mdImg = page.locator("img.taut-image");
    await expect(mdImg).toBeVisible();
    await mdImg.click();

    const popover = page.locator('[data-taut-image-popover="true"]');
    await expect(popover).toBeVisible();

    await popover.getByRole("button", { name: "50%" }).click();
    await expect(mdImg).toHaveCSS("width", /.+/);
    expect(await mdImg.evaluate((el) => (el as HTMLImageElement).style.width)).toBe("50%");

    // Click directly on the Pencil SVG inside Edit button
    await popover.locator('button[aria-label*="Edit"], button[aria-label*="编辑"] svg').click();
    const altInput = popover.locator('input[type="text"]').first();
    await expect(altInput).toBeVisible();
    await altInput.fill("Updated Badge");
    await popover.locator('button[type="submit"]').click();
    await expect(mdImg).toHaveAttribute("alt", "Updated Badge");

    // Click directly on the Trash SVG inside Delete button
    await popover.locator('button[aria-label*="Delete"], button[aria-label*="删除"] svg').click();
    await expect(mdImg).toHaveCount(0);

    // Ctrl+Z restores the deleted image cleanly with its edited Alt and #w=50% intact
    await page.keyboard.press("Control+z");
    await expect(mdImg).toHaveCount(1);
    await expect(mdImg).toHaveAttribute("alt", "Updated Badge");

    // Source roundtrip preserves #w=50%
    await page.keyboard.press("Control+/");
    await expect(page.locator(".cm-content")).toContainText("#w=50%");

    expect(errors).toEqual([]);
  });

  test("4. handles LinkPopover SVG icon clicks, Escape dismissal without keyup bounce, and Unlink/Undo", async ({
    page,
  }) => {
    const errors = attachConsoleGuards(page);
    await page.goto("/");
    await expect(page.locator(".ProseMirror")).toBeVisible();

    await loadMarkdownViaSourceMode(page, "Visit [Taut Docs](https://example.com/docs) today.\n");

    const link = page.locator('.ProseMirror a[href="https://example.com/docs"]');
    await expect(link).toBeVisible();

    // Stress-test rapid click + immediate Escape 10 times: pending rAFs MUST be cancelled
    // and LinkPopover must never bounce back open after Escape.
    const popover = page.locator('[data-taut-link-popover="true"]');
    for (let i = 0; i < 10; i += 1) {
      await link.click();
      await page.keyboard.press("Escape");
      await expect(popover).toBeHidden();
    }
    await page.waitForTimeout(120);
    await expect(popover).toBeHidden();

    // Reopen and click Edit SVG icon
    await link.click();
    await expect(popover).toBeVisible();
    await popover.locator('button[aria-label*="Edit"], button[aria-label*="编辑"] svg').click();

    const inputs = popover.locator('input[type="text"]');
    await expect(inputs).toHaveCount(2);
    await inputs.nth(0).fill("Taut Guide");
    await inputs.nth(1).fill("https://example.com/guide");
    await popover.locator('button[type="submit"]').click();

    const updatedLink = page.locator('.ProseMirror a[href="https://example.com/guide"]');
    await expect(updatedLink).toHaveText("Taut Guide");

    // Click Unlink SVG icon -> removes <a> while keeping text, Ctrl+Z restores it
    await updatedLink.click();
    await expect(popover).toBeVisible();
    await popover.locator('button[aria-label*="Remove"], button[aria-label*="取消"] svg').click();
    await expect(page.locator(".ProseMirror a")).toHaveCount(0);
    await expect(page.locator(".ProseMirror")).toContainText("Taut Guide");

    await page.keyboard.press("Control+z");
    await expect(page.locator('.ProseMirror a[href="https://example.com/guide"]')).toHaveCount(1);

    expect(errors).toEqual([]);
  });

  test("5. Math Block captures immediate typing after $$ and deletes empty block on immediate Backspace", async ({
    page,
  }) => {
    const errors = attachConsoleGuards(page);
    await page.goto("/");
    await expect(page.locator(".ProseMirror")).toBeVisible();

    await loadMarkdownViaSourceMode(page, "Math test\n\n");

    const editor = page.locator(".ProseMirror");
    await editor.locator("p").last().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");

    // Type "$$ " at the start of an empty paragraph and immediately type formula without waiting
    await page.keyboard.type("$$ a^2 + b^2 = c^2");
    const textarea = page.locator(".taut-math-block-textarea").first();
    await expect(textarea).toHaveValue("a^2 + b^2 = c^2");

    await page.keyboard.press("Escape");
    await expect(page.locator(".taut-math-block .katex-display")).toBeVisible();

    // Insert empty Math Block via Ctrl+Shift+M and immediately press Backspace
    await page.keyboard.press("Control+End");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Control+Shift+M");
    await expect(page.locator(".taut-math-block")).toHaveCount(2);
    await page.keyboard.press("Backspace");
    await expect(page.locator(".taut-math-block")).toHaveCount(1);

    expect(errors).toEqual([]);
  });

  test("6. Find & Replace highlights across prose + code block and restores focus on Escape for immediate Ctrl+Z", async ({
    page,
  }) => {
    const errors = attachConsoleGuards(page);
    await page.goto("/");
    await expect(page.locator(".ProseMirror")).toBeVisible();

    const doc = [
      "Prose has targetToken here and uniqueWord once.",
      "",
      "```ts",
      "const value = targetToken;",
      "```",
      "",
    ].join("\n");
    await loadMarkdownViaSourceMode(page, doc);

    // Search "targetToken" -> matches BOTH prose and embedded CodeMirror code block (2 matches)
    await page.keyboard.press("Control+h");
    const findBar = page.getByRole("region", { name: /Find|查找/i });
    await expect(findBar).toBeVisible();

    const inputs = findBar.locator('input[type="text"]');
    await inputs.nth(0).fill("targetToken");
    await expect(findBar).toContainText("1 / 2");
    await expect(page.locator(".taut-search-match")).toHaveCount(1);
    await expect(page.locator(".cm-taut-search-match")).toHaveCount(1);

    // Replace sole occurrence "uniqueWord" -> Replace button becomes disabled -> Escape still closes & focuses editor -> Ctrl+Z undoes immediately
    await inputs.nth(0).fill("uniqueWord");
    await expect(findBar).toContainText("1 / 1");
    await inputs.nth(1).fill("replacedWord");

    const replaceBtn = findBar.getByRole("button", { name: /^(Replace|替换)$/ });
    await replaceBtn.click();
    await expect(page.locator(".ProseMirror")).toContainText("replacedWord");
    await expect(replaceBtn).toBeDisabled();

    await page.keyboard.press("Escape");
    await expect(findBar).toBeHidden();

    // Immediately Ctrl+Z without clicking into the editor first
    await page.keyboard.press("Control+z");
    await expect(page.locator(".ProseMirror")).toContainText("uniqueWord");

    expect(errors).toEqual([]);
  });

  test("7. Multi-tab lifecycle and narrow viewport (760x640) stay overflow-free", async ({
    page,
  }) => {
    const errors = attachConsoleGuards(page);
    await page.setViewportSize({ width: 760, height: 640 });
    await page.goto("/");
    await expect(page.locator(".ProseMirror")).toBeVisible();

    // Open second tab -> TabBar appears and fresh empty editor finishes mounting
    await page.keyboard.press("Control+n");
    const tablist = page.getByRole("tablist");
    await expect(tablist).toBeVisible();
    await expect(tablist.getByRole("tab")).toHaveCount(2);
    await expect(page.locator(".ProseMirror")).toHaveText("");

    // Type text in tab 2, cycle with Ctrl+Tab, verify content persists across tab switches
    await page.locator(".ProseMirror").click();
    await page.keyboard.type("Second Tab Note");
    await expect(page.locator(".ProseMirror")).toContainText("Second Tab Note");
    await page.keyboard.press("Control+Tab");
    await expect(page.locator(".ProseMirror")).toContainText(/Taut/);
    await page.keyboard.press("Control+Tab");
    await expect(page.locator(".ProseMirror")).toContainText("Second Tab Note");

    // Check narrow viewport has no horizontal overflow
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    expect(hasHorizontalOverflow).toBe(false);

    // QuickOpen modal stays inside narrow viewport
    await page.keyboard.press("Control+e");
    const quickOpen = page.getByRole("dialog", { name: /Quick Open|快速打开/i });
    await expect(quickOpen).toBeVisible();
    const box = await quickOpen.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(760);
    await page.keyboard.press("Escape");

    expect(errors).toEqual([]);
  });

  test("8. Data-safety: rapid multi-tab switch & immediate WYSIWYG<->Source toggle never drop characters, and Help -> Check for Updates opens standalone UpdateModal", async ({
    page,
  }) => {
    const errors = attachConsoleGuards(page);
    await page.goto("/");
    await expect(page.locator(".ProseMirror")).toBeVisible();

    // Open Tab 2 and immediately type + switch to Source Mode (0ms after typing, inside 200ms debounce!)
    await page.keyboard.press("Control+n");
    await expect(page.getByRole("tab")).toHaveCount(2);
    await expect(page.locator(".ProseMirror")).toHaveText("");

    await page.locator(".ProseMirror").click();
    await page.keyboard.type("ZeroLossRapidSwitch");
    // Immediately switch to Source Mode WITHOUT waiting for debounce
    await page.keyboard.press("Control+/");
    await expect(page.locator(".cm-content")).toContainText("ZeroLossRapidSwitch");

    // Edit in Source Mode, switch back to WYSIWYG, type again, and IMMEDIATELY cycle tabs (Ctrl+Tab)
    await page.locator(".cm-content").click();
    await page.keyboard.press("End");
    await page.keyboard.type(" PlusSource");
    await page.keyboard.press("Control+/");
    await expect(page.locator(".ProseMirror")).toContainText("ZeroLossRapidSwitch PlusSource");

    await page.locator(".ProseMirror").click();
    await page.keyboard.press("End");
    await page.keyboard.type(" AndBack");
    // Immediately switch to Tab 1 without waiting 200ms, then return to Tab 2
    await page.keyboard.press("Control+Tab");
    await expect(page.locator(".ProseMirror")).toContainText(/Taut/);
    await page.keyboard.press("Control+Tab");
    await expect(page.locator(".ProseMirror")).toContainText(
      "ZeroLossRapidSwitch PlusSource AndBack",
    );

    // Verify Undo (Ctrl+Z) & Redo (Ctrl+Y / Cmd+Shift+Z) work cleanly in Tab 2
    await page.locator(".ProseMirror").click();
    await page.keyboard.press("End");
    await page.keyboard.type(" TempWord");
    await expect(page.locator(".ProseMirror")).toContainText("TempWord");
    await page.keyboard.press("Control+z");
    await expect(page.locator(".ProseMirror")).not.toContainText("TempWord");
    await page.keyboard.press("Control+y");
    await expect(page.locator(".ProseMirror")).toContainText("TempWord");

    // Click Help -> Check for Updates: MUST open standalone Software Updates dialog directly (NOT Preferences!)
    await page.getByRole("menuitem", { name: /^(帮助|Help)$/ }).click();
    await page.getByRole("menuitem", { name: /检查更新|Check for Updates/i }).click();

    const updateDialog = page.getByRole("dialog", { name: /软件更新|Software Updates/i });
    await expect(updateDialog).toBeVisible();
    await expect(page.getByRole("dialog", { name: /偏好设置|Preferences/i })).toHaveCount(0);

    // Result message & actions are immediately visible inside the compact dialog without scrolling
    const releasesLink = updateDialog.getByRole("button", {
      name: /前往 GitHub Releases|Open GitHub Releases/i,
    });
    await expect(releasesLink).toBeVisible();

    const cardBox = await updateDialog.locator("> div").first().boundingBox();
    const linkBox = await releasesLink.boundingBox();
    expect(cardBox).not.toBeNull();
    expect(linkBox).not.toBeNull();
    expect(cardBox!.width).toBeLessThanOrEqual(440);
    expect(linkBox!.y + linkBox!.height).toBeLessThanOrEqual(cardBox!.y + cardBox!.height + 2);

    await page.keyboard.press("Escape");
    await expect(updateDialog).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("9. Multi-tab rapid typing, 0ms switching, WYSIWYG<->Source burst, close, and Ctrl+Shift+T reopen preserve all edits", async ({
    page,
  }) => {
    const errors = attachConsoleGuards(page);
    await page.goto("/");
    await expect(page.locator(".ProseMirror")).toBeVisible();

    // Create Tab 2 and Tab 3 (total 3 open tabs)
    await page.keyboard.press("Control+n");
    await expect(page.getByRole("tab")).toHaveCount(2);
    await expect(page.locator(".ProseMirror")).toHaveText("");
    await page.locator(".ProseMirror").click();
    await page.keyboard.type("TabTwoAlpha");

    // Immediately create Tab 3 WITHOUT waiting 200ms debounce!
    await page.keyboard.press("Control+n");
    await expect(page.getByRole("tab")).toHaveCount(3);
    await expect(page.locator(".ProseMirror")).toHaveText("");
    await page.locator(".ProseMirror").click();
    await page.keyboard.type("TabThreeGamma");

    // Rapid 0ms cycle back to Tab 2 (Ctrl+Shift+Tab), append in Source Mode, switch back, and cycle to Tab 3
    await page.keyboard.press("Control+Shift+Tab");
    await expect(page.locator(".ProseMirror")).toContainText("TabTwoAlpha");
    await page.keyboard.press("Control+/");
    await expect(page.locator(".cm-content")).toContainText("TabTwoAlpha");
    await page.locator(".cm-content").click();
    await page.keyboard.press("End");
    await page.keyboard.type(" BetaTwo");
    await page.keyboard.press("Control+/");
    await expect(page.locator(".ProseMirror")).toContainText("TabTwoAlpha BetaTwo");

    // Immediately switch to Tab 3 (Ctrl+Tab), verify Tab 3 has ZERO cross-tab contamination
    await page.keyboard.press("Control+Tab");
    await expect(page.locator(".ProseMirror")).toContainText("TabThreeGamma");
    await expect(page.locator(".ProseMirror")).not.toContainText("TabTwoAlpha");

    // Append in Tab 3 and immediately close Tab 3 via Ctrl+W (auto-accept browser confirm dialog)
    await page.locator(".ProseMirror").click();
    await page.keyboard.press("End");
    await page.keyboard.type(" DeltaThree");
    page.once("dialog", (dialog) => void dialog.accept());
    await page.keyboard.press("Control+w");
    await expect(page.getByRole("tab")).toHaveCount(2);

    // Tab 2 must remain intact after closing Tab 3
    await expect(page.locator(".ProseMirror")).toContainText("TabTwoAlpha BetaTwo");

    // Reopen closed Tab 3 with Ctrl+Shift+T -> must restore its exact flushed text!
    await page.keyboard.press("Control+Shift+T");
    await expect(page.getByRole("tab")).toHaveCount(3);
    await expect(page.locator(".ProseMirror")).toContainText("TabThreeGamma DeltaThree");

    expect(errors).toEqual([]);
  });

  test("10. Audit regressions: modal blocks shortcuts, code block Ctrl+Shift+K keeps line, raw HTML heading does not shift TOC, and lookahead regex replaces", async ({
    page,
  }) => {
    const errors = attachConsoleGuards(page);
    await page.goto("/");
    await expect(page.locator(".ProseMirror")).toBeVisible();

    // 1. BUG-009: Modal dialog open blocks global Ctrl+N & Ctrl+/ from mutating background tabs/mode
    await page.keyboard.press("Control+,");
    const settingsDialog = page.getByRole("dialog", { name: /Preferences|偏好设置/i });
    await expect(settingsDialog).toBeVisible();
    await page.keyboard.press("Control+n");
    await page.keyboard.press("Control+/");
    await page.keyboard.press("Escape");
    await expect(settingsDialog).toBeHidden();
    await expect(page.getByRole("tab")).toHaveCount(0); // Still single document (TabBar hidden)
    await expect(page.locator(".ProseMirror")).toBeVisible(); // Still in WYSIWYG mode

    // 2. BUG-006 + BUG-010: Raw HTML <h1> does not shift TOC, and Ctrl+Shift+K in code block does not delete line
    const doc = [
      '<h1 align="center">Raw HTML Banner</h1>',
      "",
      "[TOC]",
      "",
      "## First Heading",
      "",
      "```ts",
      "const line1 = 1;",
      "const line2 = 2;",
      "```",
      "",
      "## Second Heading",
      "",
    ].join("\n");
    await loadMarkdownViaSourceMode(page, doc);

    const tocLinks = page.locator("nav.taut-toc a.taut-toc-link");
    await expect(tocLinks).toHaveCount(2);
    await expect(tocLinks.nth(0)).toHaveText("First Heading");
    await expect(tocLinks.nth(1)).toHaveText("Second Heading");

    // Focus first line inside embedded CodeMirror code block and press Ctrl+Shift+K -> line1 MUST survive!
    const cmFirstLine = page.locator(".taut-code-block .cm-line").first();
    await cmFirstLine.click();
    await page.keyboard.press("Control+Shift+K");
    await expect(page.locator(".taut-code-block")).toContainText("const line1 = 1;");

    // 3. BUG-011: Regex lookahead foo(?=bar) Replace All in Source Mode works accurately
    await page.keyboard.press("Control+/");
    const cmContent = page.locator(".cm-content");
    await expect(cmContent).toBeVisible();
    await cmContent.click();
    await page.keyboard.press("Control+a");
    await page.keyboard.insertText("foobar foobaz foobar");

    await page.keyboard.press("Control+h");
    const findBar = page.getByRole("region", { name: /Find|查找/i });
    await expect(findBar).toBeVisible();
    await findBar.getByRole("button", { name: /Regular Expression|正则/i }).click();
    const inputs = findBar.locator('input[type="text"]');
    await inputs.nth(0).fill("foo(?=bar)");
    await expect(findBar).toContainText("1 / 2");
    await inputs.nth(1).fill("QUX");
    await findBar.getByRole("button", { name: /Replace All|全部替换/i }).click();
    await expect(cmContent).toContainText("QUXbar foobaz QUXbar");

    await page.keyboard.press("Escape");
    expect(errors).toEqual([]);
  });

  test("11. File -> Export PDF opens PdfExportModal, persists layout presets, and closes cleanly on Escape", async ({
    page,
  }) => {
    const errors = attachConsoleGuards(page);
    await page.goto("/");
    await expect(page.locator(".ProseMirror")).toBeVisible();

    await page.getByRole("menuitem", { name: /^(File|文件)$/ }).click();
    await page.getByRole("menuitem", { name: /Export PDF|导出 PDF/i }).click();

    const pdfDialog = page.getByRole("dialog", { name: /Export PDF|导出 PDF/i });
    await expect(pdfDialog).toBeVisible();

    const letterBtn = pdfDialog.getByRole("button", { name: /^Letter$/i });
    const landscapeBtn = pdfDialog.getByRole("button", { name: /Landscape|横向/i });
    const wideBtn = pdfDialog.getByRole("button", { name: /Wide|宽边距/i });
    await letterBtn.click();
    await landscapeBtn.click();
    await wideBtn.click();

    await expect(letterBtn).toHaveAttribute("aria-pressed", "true");
    await expect(landscapeBtn).toHaveAttribute("aria-pressed", "true");
    await expect(wideBtn).toHaveAttribute("aria-pressed", "true");

    await page.keyboard.press("Escape");
    await expect(pdfDialog).toBeHidden();

    // Reopen and verify chosen presets persisted cleanly
    await page.getByRole("menuitem", { name: /^(File|文件)$/ }).click();
    await page.getByRole("menuitem", { name: /Export PDF|导出 PDF/i }).click();
    await expect(pdfDialog).toBeVisible();
    await expect(pdfDialog.getByRole("button", { name: /^Letter$/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(pdfDialog.getByRole("button", { name: /Landscape|横向/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.keyboard.press("Escape");
    await expect(pdfDialog).toBeHidden();
    expect(errors).toEqual([]);
  });
});
