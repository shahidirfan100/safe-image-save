# Safe Image Save roadmap

Reviewed December 3, 2026. This is a source and listing audit, not a new test of live websites. The [Edge listing](https://microsoftedge.microsoft.com/addons/detail/ffeobdhbjnfpchelpapomoljheenakik) is ahead of the README's pre-release wording and the repository's main manifest (0.1.2). [PR #1](https://github.com/shahidirfan100/safe-image-save/pull/1) already addresses context menu setup and an optional X image flow; confirm the live package and the branch before calling any of that work shipped. Keep [PLAN.md](PLAN.md) as the original build plan.

## Where we can win

Help someone right-click one image and save a correctly encoded file without uploading it to a converter. Publish a short support matrix and handle failure well. “Offline” doesn't mean a website image is guaranteed to be available without the network: the extension may need to read the selected original again. Distinguish that browser request from sending pixels to an external conversion service.

| Alternative | What it already does | Our response |
| --- | --- | --- |
| [Save Picture As](https://microsoftedge.microsoft.com/addons/detail/save-picture-as/ndnaijongmaianoggepapofmiemjnmmc) | Right-click PNG/JPEG/WebP, quality controls, and transparency handling; advertises local conversion. | Local conversion and JPEG quality are table stakes. Show the exact output, a useful reason when saving fails, and an obvious next step. |
| [AnyFormat](https://microsoftedge.microsoft.com/addons/detail/anyformat-save-image-as/bklhjonapbhmhgjppbfnnlkjljckdgge) | Offers more output formats, folder choice, and a completion notification. | Don't compete on format count. Give frequent users an explicit preferred-format action, predictable filenames, and a clear finished state. |
| [SE Save Image As Type](https://microsoftedge.microsoft.com/addons/search/save%20image%20as%20type?hl=en-US) | Edge search lists AVIF alongside common output formats. | AVIF is not a unique selling point. Make availability depend on actual encoder capability, and never rename a fallback file as AVIF. |

Competitor features are publisher descriptions, not hands-on benchmark results.

## Current workflow and friction

- The context menu is image-only and the baseline manifest has no persistent content script or host permissions. The converter checks the returned MIME before download. Keep both properties. [Manifest](manifest.json) · [Converter](shared/image-converter.js)
- The popup saves a **Preferred format**, but the current menu only has explicit per-format commands. Either make that preference drive a clearly named quick-save item or remove it. [Popup](popup/popup.js) · [Menu](service-worker.js)
- The worker reports **Saved** after the browser accepts a download request, before completion. A later interruption can leave a misleading toast or history entry. [Download flow](service-worker.js)
- Settings and recent saves share one storage object. Popup changes and concurrent downloads can write older copies of that object. History is enabled by default in main; disabling it currently hides existing entries but does not clear them. This is a usability and privacy choice, not evidence of remote exposure. [Settings](shared/utils.js) · [Popup](popup/popup.js)
- The baseline converter uses natural image dimensions and a page canvas with no explicit pixel budget. Cross-origin or protected images can fail, and a selected URL can need a second load. [Converter](shared/image-converter.js)
- Existing Node checks cover filenames, menu setup and manifest/assets; they do not establish the real context-menu, conversion, or download behavior in both browsers. [Tests](tests)

## P0: Ship a reliable and honest save flow

1. Verify the version running in Edge and Chrome against exact package contents. Review PR #1 before making duplicate changes. Test menu install, update and browser restart, including one right-click menu after each.
2. Test a small set of controlled fixtures: same-origin PNG with alpha, WebP to JPEG with a white matte, unsupported AVIF, blocked cross-origin pixels, animation, framed image, served blob/data inputs and oversized dimensions. Validate file signatures and browser download completion, not just the requested extension. Report refusals without bypassing site restrictions.
3. Distinguish **Converting**, **Download started**, **Saved**, and **Download couldn't finish**. Add history only after a completed download. Return one useful explanation and one safe next action for failures. Don't announce that a saved file exists when settings/history writes fail separately.
4. Validate actual encoder support and give AVIF a clear unavailable state. Explain alpha loss in JPEG and that canvas conversion exports a still frame, rather than promising animation retention. If the optional X flow ships, test grant, denial and revocation explicitly; keep the regular flow usable and preserve the no-cookie, no-referrer design.
5. Align the store description, privacy policy and screenshots to the verified build. Show right-click → format → completed download rather than desktop mockups or a privacy banner alone. Do not claim all images or all sites work.

**Done when:** unpacked Chrome and Edge complete the success cases with correct bytes and filenames, each failure case produces no mislabeled file, IPC and canvas budgets are documented, and install/restart does not duplicate the menu.

## P1: Make the daily action faster and easier to understand

- Make the preferred format a real **Save as [format]** shortcut, separate from the explicit choices, or remove the preference if testing shows no benefit. Use the top of the popup to explain the right-click workflow.
- Handle Windows reserved filenames and duplicate saves. Test Unicode, long titles and illegal filename characters. Keep browser-controlled overwrite prevention.
- Make history opt-in for new installations; give existing users a clear choice about retaining past entries, and keep **Clear history** usable while history is disabled. Separate preferences from recent-save writes and test two overlapping saves plus a preference change.
- Check keyboard navigation, value labels, non-color-only feedback, focus indication and high zoom. Use a real Edge screenshot for the store.

**Done when:** a first-time tester can save PNG and JPG without instructions, a repeat user needs fewer menu steps, and history off creates no new records. Use short, consent-based usability sessions rather than adding telemetry.

## P2: Add only what real use justifies

Consider a small, opt-in one-image preview showing output dimensions, transparency handling, and final name if testers repeatedly ask what they'll receive. Do not add batch page scanning, upload-based converters, unsolicited permission grants, or a general image editor. Revisit folder rules only if repeat users need them; the default right-click conversion should stay quick.
