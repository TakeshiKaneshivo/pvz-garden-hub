"""Full end-to-end acceptance tests for pvz-garden-hub."""
from __future__ import annotations

import base64
import json
import os
import socket
import struct
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request
import zlib
from pathlib import Path

from playwright.sync_api import Page, TimeoutError as PlaywrightTimeoutError, expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SCREENSHOT_DIR = Path(
    os.environ.get("PVZ_SCREENSHOT_DIR")
    or str(Path(tempfile.gettempdir()) / "pvz-hub-e2e")
)
MOUNT = "/saves/userdata/"

ALL_MODE_KEYS = [
    "survival_pool",
    "survival_day",
    "survival_night",
    "survival_fog",
    "survival_roof",
    "vasebreaker_endless",
    "izombie_endless",
]


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _http_head_or_get(url: str) -> tuple[int, dict[str, str], bytes]:
    req = urllib.request.Request(url, method="GET")
    with urllib.request.urlopen(req, timeout=15) as resp:
        headers = {k.lower(): v for k, v in resp.headers.items()}
        body = resp.read()
        return resp.status, headers, body


class PvzHubBaseTestCase(unittest.TestCase):
    __test__ = False
    data_dir: tempfile.TemporaryDirectory[str]
    server_proc: subprocess.Popen[str]
    base_url: str
    pw = None
    chromium_browser = None
    use_swiftshader: bool = False

    @classmethod
    def setUpClass(cls) -> None:
        SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
        server_entry = ROOT / "server" / "dist" / "index.js"
        static_dir = ROOT / "web" / "dist"
        assets_dir = ROOT / "dist-assets"
        if not server_entry.is_file():
            raise RuntimeError("Missing server/dist/index.js; run `cd server && npm run build` first.")
        if not (static_dir / "index.html").is_file():
            raise RuntimeError("Missing web/dist/index.html; run `cd web && npm run build` first.")
        if not (assets_dir / "assets-manifest.json").is_file():
            raise RuntimeError("Missing dist-assets/assets-manifest.json; run build-assets.py first.")

        cls.data_dir = tempfile.TemporaryDirectory(prefix="pvz-hub-e2e-")
        cls.addClassCleanup(cls.data_dir.cleanup)

        port = _free_port()
        cls.base_url = f"http://127.0.0.1:{port}"
        env = {
            **os.environ,
            "PORT": str(port),
            "DATA_DIR": cls.data_dir.name,
            "STATIC_DIR": str(static_dir),
            "ASSETS_DIR": str(assets_dir),
            "DEFAULT_LANG": "zh",
        }
        cls.server_proc = subprocess.Popen(
            ["node", str(server_entry)],
            cwd=str(ROOT / "server"),
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )

        def _stop_server() -> None:
            if cls.server_proc.poll() is None:
                cls.server_proc.terminate()
                try:
                    cls.server_proc.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    cls.server_proc.kill()
                    cls.server_proc.wait(timeout=5)
            if cls.server_proc.stdout:
                cls.server_proc.stdout.close()

        cls.addClassCleanup(_stop_server)

        deadline = time.monotonic() + 20.0
        while time.monotonic() < deadline:
            if cls.server_proc.poll() is not None:
                out = cls.server_proc.stdout.read() if cls.server_proc.stdout else ""
                raise RuntimeError(f"Server exited early ({cls.server_proc.returncode}): {out}")
            try:
                status, _, body = _http_head_or_get(f"{cls.base_url}/api/health")
                if status == 200 and json.loads(body).get("ok") is True:
                    break
            except Exception:
                time.sleep(0.2)
        else:
            raise TimeoutError("Timed out waiting for /api/health")

        cls.pw = sync_playwright().start()
        cls.addClassCleanup(cls.pw.stop)
        sw_env = os.environ.get("PVZ_USE_SWIFTSHADER", "").strip().lower()
        if sw_env in ("1", "true", "yes"):
            use_swiftshader = True
        elif sw_env in ("0", "false", "no"):
            use_swiftshader = False
        else:
            use_swiftshader = sys.platform != "darwin" or bool(os.environ.get("CI"))
        cls.use_swiftshader = use_swiftshader

        launch_opts = {
            "headless": True,
            "args": ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] if use_swiftshader else [],
        }
        chrome_candidates = [
            os.environ.get("PVZ_BROWSER_EXECUTABLE", ""),
            cls.pw.chromium.executable_path,
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        ]
        for candidate in chrome_candidates:
            if candidate and Path(candidate).is_file():
                launch_opts["executable_path"] = candidate
                break
        cls.chromium_browser = cls.pw.chromium.launch(**launch_opts)
        cls.addClassCleanup(cls.chromium_browser.close)

    def _new_context(self, width: int = 1280, height: int = 800, has_touch: bool = False):
        ctx = self.chromium_browser.new_context(
            viewport={"width": width, "height": height},
            has_touch=has_touch,
        )
        self.addCleanup(ctx.close)
        return ctx

    def _attach_collectors(self, page: Page):
        console_errors: list[str] = []
        failed_imgs: list[str] = []
        page_errors: list[str] = []
        bad_responses: list[str] = []

        def on_console(msg):
            txt = msg.text
            if "failed to load image" in txt.lower():
                failed_imgs.append(txt)
            if msg.type == "error":
                # Emscripten routes PvZ-Portable's benign C++ stderr startup/loading logs to console.error
                benign_prefixes = (
                    "Product:",
                    "BuildNum:",
                    "CommitDate:",
                    "RegEmu:",
                    "session id:",
                    "Resource Loading Time:",
                    "'reanim/",
                    "compile ",
                    "loading ",
                    "preloading:",
                    "LOADING:",
                    "LOADED:",
                    "First Draw Time:",
                )
                if not txt.startswith(benign_prefixes):
                    console_errors.append(txt)

        page.on("console", on_console)
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on(
            "response",
            lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 500 else None,
        )
        return {
            "console_errors": console_errors,
            "failed_imgs": failed_imgs,
            "page_errors": page_errors,
            "bad_responses": bad_responses,
        }

    def _assert_clean_collectors(self, col: dict[str, list[str]]) -> None:
        self.assertEqual(col["page_errors"], [], f"Unexpected pageerrors: {col['page_errors']}")
        self.assertEqual(col["failed_imgs"], [], f"Failed to Load Image detected: {col['failed_imgs']}")
        self.assertEqual(col["console_errors"], [], f"Console errors detected: {col['console_errors']}")
        self.assertEqual(col["bad_responses"], [], f"5xx responses detected: {col['bad_responses']}")

    def _wait_player_ready(self, page: Page, timeout_sec: float = 65.0) -> None:
        page.wait_for_function(
            """() => {
                const panel = document.querySelector('#panel');
                if (panel && !panel.hidden) return true;
                return typeof Module !== 'undefined'
                    && typeof Module._pvzAdapterGetState === 'function'
                    && document.querySelector('#splash') === null;
            }""",
            timeout=int(timeout_sec * 1000),
        )
        panel = page.locator("#panel")
        if panel.count() > 0 and panel.is_visible():
            self.fail(f"Player showed fatal error panel: {panel.inner_text()}")
        # Click through Title Screen ("CLICK TO START" at 400, 550) until SCENE_MENU (1)
        deadline = time.monotonic() + timeout_sec
        while time.monotonic() < deadline:
            scene = page.evaluate("() => Module._pvzAdapterGetState(1)")
            if scene == 1:
                break
            self._click_canvas(page, 400, 550)
            page.wait_for_timeout(200)
        self.assertEqual(page.evaluate("() => Module._pvzAdapterGetState(1)"), 1)
        page.wait_for_timeout(600 if self.use_swiftshader else 300)

    def _click_canvas(self, page: Page, x: float, y: float) -> None:
        box = page.locator("#canvas").bounding_box()
        self.assertIsNotNone(box)
        page.mouse.click(box["x"] + x * box["width"] / 800.0, box["y"] + y * box["height"] / 600.0)

    def _register_user_ui(self, page: Page, username: str, display_name: str, password: str) -> None:
        page.get_by_role("button", name="还没有账号？去注册").click()
        page.locator("#reg-user").fill(username)
        page.locator("#reg-display").fill(display_name)
        page.locator("#reg-pass").fill(password)
        page.locator("#reg-pass2").fill(password)
        page.locator("form.pvz-form button[type='submit']").click()
        page.locator(".saves-lobby").wait_for(timeout=15000)

    def _login_user_ui(self, page: Page, username: str, password: str) -> None:
        page.locator("#login-user").fill(username)
        page.locator("#login-pass").fill(password)
        page.locator("form.pvz-form button[type='submit']").click()
        page.locator(".saves-lobby").wait_for(timeout=15000)

    def _create_save_ui(self, page: Page, name: str, origin: str) -> None:
        page.get_by_role("button", name="+ 创建存档").click()
        page.locator("#new-save-name").fill(name)
        if origin == "full_unlock":
            page.locator(".origin-option-card", has_text="全解锁创建").click()
        else:
            page.locator(".origin-option-card", has_text="从零创建").click()
        page.locator(".pvz-modal-card button[type='submit']").click()
        page.locator(".save-card", has_text=name).wait_for(timeout=10000)

    def _confirm_pvz_modal(self, page: Page, button_name: str, wait_detached: bool = False) -> None:
        dlg = page.locator(".pvz-modal-card")
        dlg.wait_for(timeout=10000)
        dlg.get_by_role("button", name=button_name, exact=True).click()
        if wait_detached:
            dlg.wait_for(state="detached", timeout=10000)

    def _assert_sunflower_favicon(self, page: Page) -> None:
        """Verify <link rel='icon'> resolves to sunflower-icon.png and not a blob URL."""
        hrefs = page.evaluate(
            """() => Array.from(document.querySelectorAll('link[rel~="icon"]'))
                .map(el => el.getAttribute('href') || '')"""
        )
        self.assertGreater(len(hrefs), 0, "Expected at least one <link rel='icon'> element")
        for href in hrefs:
            self.assertIn("/sunflower-icon.png", href)
            self.assertFalse(href.startswith("blob:"), f"Unexpected blob favicon URL: {href}")

    def _assert_logout_button_style(self, page: Page) -> None:
        """Verify the logout button uses the unified slate base with subtle-danger styling."""
        cls = page.get_by_role("button", name="退出登录").get_attribute("class") or ""
        self.assertIn("pvz-btn-slate", cls)
        self.assertIn("subtle-danger", cls)

    def _open_player_settings(self, page: Page, lang: str = "zh"):
        btn_name = "Settings" if lang == "en" else "设置"
        dlg_name = "Settings & Controls" if lang == "en" else "设置与操作说明"
        page.locator(".player-toolbar").get_by_role("button", name=btn_name).click()
        dlg = page.get_by_role("dialog", name=dlg_name)
        dlg.wait_for()
        return dlg

    def _assert_settings_header_fullscreen_left_of_close(self, settings_dlg) -> None:
        """Verify 网页全屏 (when present) sits inside .settings-header-actions immediately left of 关闭."""
        header_actions = settings_dlg.locator(".settings-header-actions")
        self.assertEqual(header_actions.count(), 1)
        close_btn = header_actions.get_by_role("button", name="关闭")
        self.assertTrue(close_btn.is_visible())
        fs_btn = header_actions.get_by_role("button", name="网页全屏", exact=False)
        if fs_btn.count() > 0:
            self.assertTrue(fs_btn.is_visible())
            fs_box = fs_btn.bounding_box()
            close_box = close_btn.bounding_box()
            self.assertIsNotNone(fs_box)
            self.assertIsNotNone(close_box)
            self.assertLessEqual(fs_box["x"] + fs_box["width"], close_box["x"] + 2)

    def _assert_portrait_fullscreen_guide(self, page: Page) -> None:
        """Verify .portrait-banner shows 如何全屏 left of 知道了 and opens MobileFullscreenModal."""
        banner = page.locator(".portrait-banner")
        banner.wait_for(timeout=10000)
        self.assertTrue(banner.is_visible())
        self.assertIn("建议横屏游玩", banner.inner_text())

        how_btn = banner.get_by_role("button", name="如何全屏", exact=False)
        dismiss_btn = banner.get_by_role("button", name="知道了", exact=True)
        self.assertTrue(how_btn.is_visible())
        self.assertTrue(dismiss_btn.is_visible())
        how_box = how_btn.bounding_box()
        dismiss_box = dismiss_btn.bounding_box()
        self.assertIsNotNone(how_box)
        self.assertIsNotNone(dismiss_box)
        self.assertLessEqual(how_box["x"] + how_box["width"], dismiss_box["x"] + 2)

        how_btn.wait_for(state="visible", timeout=5000)
        self.assertTrue(how_btn.is_enabled())
        how_btn.click()
        guide_dlg = page.get_by_role("dialog", name="手机全屏视野指南")
        try:
            guide_dlg.wait_for(timeout=2500)
        except PlaywrightTimeoutError:
            if not guide_dlg.is_visible():
                how_btn.click()
            guide_dlg.wait_for(timeout=8000)
        self.assertTrue(guide_dlg.is_visible())
        self.assertIn("Android", guide_dlg.inner_text())
        close_or_dismiss = guide_dlg.get_by_role("button", name="关闭").or_(
            guide_dlg.get_by_role("button", name="知道了")
        )
        close_or_dismiss.first.click()
        guide_dlg.wait_for(state="detached", timeout=5000)

    def _assert_player_toolbar_palette(
        self,
        page: Page,
        is_guest: bool = False,
        is_sandbox: bool = False,
        lang: str = "zh",
    ) -> None:
        """Verify minimalist icon-only player/sandbox toolbar buttons and palette classes."""
        toolbar = page.locator(".player-toolbar")
        right_buttons = toolbar.locator(".toolbar-right button")
        self.assertEqual(right_buttons.count(), 3)
        for idx in range(3):
            btn = right_buttons.nth(idx)
            self.assertEqual(btn.inner_text().strip(), "")
            self.assertTrue((btn.get_attribute("aria-label") or "").strip())

        if is_sandbox:
            primary_name = "Sandbox Tools" if lang == "en" else "沙盒工具"
            primary_cls = toolbar.get_by_role("button", name=primary_name).get_attribute("class") or ""
            self.assertIn("pvz-btn-leaf", primary_cls)
            self.assertIn("pvz-icon-btn", primary_cls)
            util_names = ("Settings", "Hide") if lang == "en" else ("设置", "收起")
        else:
            util_names = (
                ("Endless Leaderboard", "Settings", "Hide")
                if lang == "en"
                else ("无尽排行榜", "设置", "收起")
            )
        for util_name in util_names:
            util_cls = toolbar.get_by_role("button", name=util_name).get_attribute("class") or ""
            self.assertIn("pvz-btn-slate", util_cls, f"Expected {util_name!r} to use pvz-btn-slate")
            self.assertIn("pvz-icon-btn", util_cls, f"Expected {util_name!r} to use pvz-icon-btn")


class PvzHubFastE2ETests(PvzHubBaseTestCase):
    __test__ = True

    def test_english_default_and_manual_language_preference(self) -> None:
        page = self._new_context().new_page()
        # The shared test server deliberately defaults to Chinese for the other UI tests.
        page.route("**/api/config", lambda route: route.fulfill(json={"defaultLang": "en"}))
        _, _, manifest_body = _http_head_or_get(f"{self.base_url}/assets-manifest.json")
        langs = json.loads(manifest_body)["langs"]
        en_bundle_url = f"{self.base_url}/{langs['en']['url'].lstrip('/')}"
        zh_bundle_url = f"{self.base_url}/{langs['zh']['url'].lstrip('/')}"

        page.goto(self.base_url)
        expect(page.get_by_role("button", name="Settings", exact=True)).to_be_visible()
        expect(page).to_have_title("Plants vs. Zombies")
        for path in ("/play.html?guest=1", "/sandbox.html"):
            with self.subTest(path=path):
                with page.expect_response(en_bundle_url) as bundle:
                    page.goto(f"{self.base_url}{path}")
                self.assertTrue(bundle.value.ok)
                expect(page.locator("html")).to_have_attribute("lang", "en")

        page.goto(self.base_url)
        page.get_by_role("button", name="Settings", exact=True).click()
        page.get_by_role("dialog").get_by_role("button", name="简体中文").click()
        expect(page).to_have_title("植物大战僵尸")
        page.reload()
        expect(page.get_by_role("button", name="设置", exact=True)).to_be_visible()
        with page.expect_response(zh_bundle_url) as bundle:
            page.goto(f"{self.base_url}/play.html?guest=1")
        self.assertTrue(bundle.value.ok)
        expect(page.locator("html")).to_have_attribute("lang", "zh-CN")

    def test_language_fallback_with_saved_preferences(self) -> None:
        for stored, expected_lang in (
            (None, "en"),
            ({"lang": "zh", "langExplicit": False, "musicVolume": 42}, "en"),
            ({"lang": "zh"}, "zh-CN"),
        ):
            with self.subTest(stored=stored, expected_lang=expected_lang):
                page = self._new_context().new_page()
                page.route("**/api/config", lambda route: route.abort())
                if stored is not None:
                    encoded = json.dumps(json.dumps(stored))
                    page.add_init_script(f"localStorage.setItem('pvz_hub_prefs_v1', {encoded});")

                page.goto(self.base_url)
                settings_label = "Settings" if expected_lang == "en" else "设置"
                expect(page.get_by_role("button", name=settings_label, exact=True)).to_be_visible()
                expect(page.locator("html")).to_have_attribute("lang", expected_lang)
                if stored and "musicVolume" in stored:
                    prefs = page.evaluate("() => JSON.parse(localStorage.getItem('pvz_hub_prefs_v1'))")
                    self.assertEqual(prefs["lang"], "en")
                    self.assertFalse(prefs["langExplicit"])
                    self.assertEqual(prefs["musicVolume"], stored["musicVolume"])

    def test_pc_shortcuts_settings(self) -> None:
        page = self._new_context().new_page()
        for path in ("/", "/play.html?guest=1", "/sandbox.html"):
            with self.subTest(path=path):
                page.goto(f"{self.base_url}{path}", wait_until="domcontentloaded")
                page.get_by_role("button", name="设置", exact=True).click()
                dialog = page.get_by_role("dialog", name="设置与操作说明")
                shortcut = dialog.get_by_role("button", name="快捷键")
                controls = dialog.get_by_role("button", name="操作说明")
                table = dialog.get_by_role("table")
                self.assertEqual(shortcut.get_attribute("aria-expanded"), "false")
                self.assertFalse(table.is_visible())
                controls.focus()
                page.keyboard.press("Shift+Tab")
                self.assertTrue(shortcut.evaluate("(button) => button === document.activeElement"))
                page.keyboard.press("Enter")
                table.wait_for()
                self.assertEqual(table.get_by_role("columnheader").all_text_contents(), ["按键", "用途"])
                self.assertEqual(table.locator("tbody tr td:first-child").all_text_contents(), ["1–9", "0", "空格", "Esc"])
                self.assertTrue(dialog.get_by_text("再按同一数字键可放回手上的卡片。", exact=False).is_visible())
                self.assertTrue(dialog.get_by_text("在「我是僵尸」中选择僵尸卡", exact=False).is_visible())
                page.keyboard.press("Space")
                table.wait_for(state="hidden")

        page.goto(self.base_url)
        page.set_viewport_size({"width": 390, "height": 600})
        page.get_by_role("button", name="设置", exact=True).click()
        dialog = page.get_by_role("dialog")
        dialog.get_by_role("button", name="English").click()
        dialog.get_by_role("button", name="Keyboard Shortcuts").click()
        table = dialog.get_by_role("table")
        self.assertEqual(table.get_by_role("columnheader").all_text_contents(), ["Key", "Action"])
        self.assertIn("Num Lock", dialog.inner_text())
        self.assertIn("Press the same number again to put the held card back.", dialog.inner_text())
        self.assertIn("select zombie cards in I, Zombie", dialog.inner_text())
        self.assertTrue(dialog.locator(".pvz-modal-card").evaluate("(card) => card.scrollWidth <= card.clientWidth"))
        self.assertTrue(table.evaluate(
            "(table) => table.getBoundingClientRect().right <= table.parentElement.getBoundingClientRect().right"
        ))
        page.screenshot(path=str(SCREENSHOT_DIR / "e2e-shortcuts-narrow.png"))

        for platform, user_agent in (
            ("iOS", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"),
            ("Android", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36"),
        ):
            with self.subTest(platform=platform):
                mobile = self.chromium_browser.new_context(
                    viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, user_agent=user_agent,
                )
                self.addCleanup(mobile.close)
                mobile_page = mobile.new_page()
                mobile_page.goto(self.base_url)
                mobile_page.get_by_role("button", name="设置", exact=True).tap()
                mobile_dialog = mobile_page.get_by_role("dialog", name="设置与操作说明")
                mobile_dialog.get_by_role("button", name="操作说明").wait_for()
                self.assertEqual(mobile_dialog.get_by_role("button", name="快捷键").count(), 0)

    # ------------------------------------------------------------------
    # Test 1 — HTTP Headers & Legacy SW
    # ------------------------------------------------------------------
    def test_01_http_headers_and_legacy_sw(self) -> None:
        status, headers, body = _http_head_or_get(f"{self.base_url}/assets-manifest.json")
        self.assertEqual(status, 200)
        self.assertIn("no-cache", headers.get("cache-control", ""))
        manifest = json.loads(body)

        bin_urls = [
            manifest["wasm"]["url"],
            manifest["pak"]["parts"][0]["url"],
            manifest["langs"]["zh"]["url"],
            manifest["langs"]["en"]["url"],
        ]
        for rel in bin_urls:
            url = f"{self.base_url}/{rel.lstrip('/')}"
            st, hdrs, _ = _http_head_or_get(url)
            self.assertEqual(st, 200, url)
            self.assertIn("immutable", hdrs.get("cache-control", ""), f"{url}: {hdrs}")
            self.assertNotIn("gzip", hdrs.get("content-encoding", "").lower(), f"{url}: {hdrs}")

        glue_url = f"{self.base_url}/{manifest['glue']['url'].lstrip('/')}"
        st, hdrs, _ = _http_head_or_get(glue_url)
        self.assertEqual(st, 200)
        self.assertIn("immutable", hdrs.get("cache-control", ""))

        for html_path in ["/", "/play.html", "/sandbox.html"]:
            st, hdrs, _ = _http_head_or_get(f"{self.base_url}{html_path}")
            self.assertEqual(st, 200, html_path)
            self.assertIn("no-cache", hdrs.get("cache-control", ""), f"{html_path}: {hdrs}")

        st, hdrs, body = _http_head_or_get(f"{self.base_url}/api/health")
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(body), {"ok": True})
        self.assertIn("no-store", hdrs.get("cache-control", ""))

        st, _, body = _http_head_or_get(f"{self.base_url}/api/config")
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(body), {"defaultLang": "zh"})

        ctx = self._new_context()
        page = ctx.new_page()
        col = self._attach_collectors(page)
        for route_path in ["/", "/sandbox.html"]:
            page.goto(f"{self.base_url}{route_path}", wait_until="networkidle")
            regs = page.evaluate(
                "async () => navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : 0"
            )
            self.assertEqual(regs, 0)
        self._assert_clean_collectors(col)

    # ------------------------------------------------------------------
    # Test 2 — Entry Layout & Responsive + Public Leaderboard + Settings
    # ------------------------------------------------------------------
    def test_02_entry_layout_responsive_settings_leaderboard(self) -> None:
        ctx = self._new_context(width=1280, height=800)
        page = ctx.new_page()
        col = self._attach_collectors(page)

        page.goto(f"{self.base_url}/", wait_until="networkidle")
        self.assertEqual(page.title(), "植物大战僵尸")
        self.assertEqual(page.locator(".topbar-brand").count(), 0)
        self._assert_sunflower_favicon(page)
        self.assertEqual(page.locator(".hero-pill").count(), 0)
        hero_sub = page.locator(".hero-subtitle")
        self.assertEqual(hero_sub.count(), 1)
        self.assertTrue(hero_sub.is_visible())
        self.assertIn("原版玩法", hero_sub.inner_text())

        login_card = page.locator(".home-login-card")
        self.assertTrue(login_card.is_visible())
        self.assertTrue(page.locator("#login-user").is_visible())
        self.assertTrue(page.locator("#login-pass").is_visible())
        login_submit = login_card.locator("form.pvz-form button[type='submit']")
        self.assertTrue(login_submit.is_visible())
        self.assertEqual(login_submit.inner_text().strip(), "登录")
        self.assertTrue(page.get_by_role("button", name="还没有账号？去注册").is_visible())

        alt_links = page.locator(".home-alt-links")
        guest_btn = alt_links.get_by_role("button", name="游客体验", exact=False)
        sandbox_link = alt_links.get_by_role("link", name="沙盒练习", exact=False)
        self.assertTrue(guest_btn.is_visible())
        self.assertTrue(sandbox_link.is_visible())
        self.assertEqual(sandbox_link.inner_text().strip(), "沙盒练习（支持修改器，不保存进度，不计入榜单）")

        topbar = page.locator(".lobby-topbar")
        settings_btn = topbar.get_by_role("button", name="设置", exact=False)
        lb_btn = topbar.get_by_role("button", name="无尽排行榜", exact=False)
        self.assertTrue(settings_btn.is_visible())
        self.assertTrue(lb_btn.is_visible())
        self.assertIn("pvz-btn-slate", settings_btn.get_attribute("class") or "")
        self.assertIn("pvz-btn-gold", lb_btn.get_attribute("class") or "")

        topbar_box = topbar.bounding_box()
        login_box = login_card.bounding_box()
        guest_box = guest_btn.bounding_box()
        sandbox_box = sandbox_link.bounding_box()
        self.assertIsNotNone(topbar_box)
        self.assertIsNotNone(login_box)
        self.assertIsNotNone(guest_box)
        self.assertIsNotNone(sandbox_box)
        self.assertLessEqual(topbar_box["y"] + topbar_box["height"], login_box["y"] + 1)
        self.assertLessEqual(login_box["y"] + login_box["height"], guest_box["y"] + 2)
        self.assertLessEqual(guest_box["y"] + guest_box["height"], sandbox_box["y"] + 2)

        page.screenshot(path=str(SCREENSHOT_DIR / "e2e-entry-desktop.png"), full_page=True)

        # First-visit bilingual language hint popover next to Settings; dismissed (and remembered) on Settings click
        lang_hint = page.locator(".lang-hint-popover")
        lang_hint.wait_for(state="visible", timeout=5000)
        hint_text = lang_hint.inner_text()
        self.assertIn("可在此切换界面与游戏语言", hint_text)
        self.assertIn("Switch UI & game language here", hint_text)
        self.assertIsNone(page.evaluate("() => localStorage.getItem('pvz_hub_lang_hint_seen_v1')"))

        # Settings without login: language toggle zh <-> en, sliders, operation guide & mobile fullscreen guide
        settings_btn.click()
        dialog = page.get_by_role("dialog", name="设置与操作说明")
        dialog.wait_for()
        lang_hint.wait_for(state="hidden", timeout=5000)
        self.assertEqual(page.locator(".lang-hint-popover:visible").count(), 0)
        self.assertEqual(page.evaluate("() => localStorage.getItem('pvz_hub_lang_hint_seen_v1')"), "1")

        modal_card = dialog.locator(".pvz-modal-card")
        panel_body = modal_card.locator(".pvz-panel-body")
        self.assertEqual(panel_body.count(), 1)
        body_box = panel_body.bounding_box()
        self.assertIsNotNone(body_box)

        zh_btn = dialog.get_by_role("button", name="简体中文")
        self.assertEqual(zh_btn.get_attribute("aria-pressed"), "true")
        zh_box = zh_btn.bounding_box()
        self.assertIsNotNone(zh_box)
        self.assertGreaterEqual(zh_box["x"], body_box["x"] + 2)

        dialog.get_by_role("button", name="操作说明").click()
        dialog.get_by_role("button", name="手机全屏视野指南").click()

        controls_box = dialog.locator(".help-box").filter(has=page.get_by_role("heading", name="桌面端", exact=True))
        self.assertTrue(controls_box.is_visible())
        guide_box = dialog.locator(".fullscreen-guide-box")
        self.assertTrue(guide_box.is_visible())
        self.assertIn("Android", guide_box.inner_text())

        controls_li_count = controls_box.locator("li").count()
        guide_li_count = guide_box.locator("li").count()
        self.assertGreater(controls_li_count, 0)
        self.assertGreater(guide_li_count, 0)
        self.assertGreaterEqual(controls_li_count + guide_li_count, 5)

        self.assertEqual(panel_body.locator(".fullscreen-guide-box").count(), 1)
        self.assertEqual(modal_card.evaluate("el => getComputedStyle(el).overflowY"), "hidden")
        self.assertIn(panel_body.evaluate("el => getComputedStyle(el).overflowY"), ("auto", "scroll"))
        card_box = modal_card.bounding_box()
        self.assertIsNotNone(card_box)
        self.assertLessEqual(card_box["height"], 800 * 0.92)
        self.assertLessEqual(body_box["y"] + body_box["height"], card_box["y"] + card_box["height"] - 36)
        panel_body.evaluate("el => { el.scrollTop = el.scrollHeight; }")
        guide_box_after = guide_box.bounding_box()
        self.assertIsNotNone(guide_box_after)
        self.assertLessEqual(guide_box_after["y"] + guide_box_after["height"], card_box["y"] + card_box["height"] + 1)
        panel_body.evaluate("el => { el.scrollTop = 0; }")

        music_slider = dialog.locator("#pvz-music-slider")
        sfx_slider = dialog.locator("#pvz-sfx-slider")
        music_slider.fill("42")
        music_slider.dispatch_event("input")
        sfx_slider.fill("68")
        sfx_slider.dispatch_event("input")
        prefs_raw = page.evaluate("() => JSON.parse(localStorage.getItem('pvz_hub_prefs_v1'))")
        self.assertEqual(prefs_raw["musicVolume"], 42)
        self.assertEqual(prefs_raw["sfxVolume"], 68)

        dialog.get_by_role("button", name="English").click()
        en_dialog = page.get_by_role("dialog", name="Settings & Controls")
        en_dialog.wait_for()
        hero_en = page.locator(".hero-title").inner_text()
        self.assertIn("Plants vs. Zombies", hero_en)
        self.assertNotIn("一代网页版", hero_en)
        self.assertEqual(page.title(), "Plants vs. Zombies")

        en_dialog.get_by_role("button", name="简体中文").click()
        zh_dialog = page.get_by_role("dialog", name="设置与操作说明")
        zh_dialog.wait_for()
        hero_zh = page.locator(".hero-title").inner_text()
        self.assertIn("植物大战僵尸", hero_zh)
        self.assertNotIn("一代网页版", hero_zh)
        self.assertEqual(page.title(), "植物大战僵尸")
        zh_dialog.get_by_role("button", name="关闭").click()

        # Public Leaderboard without login: all 7 mode tabs render, submit requires login
        topbar.get_by_role("button", name="无尽排行榜", exact=False).click()
        lb_dialog = page.get_by_role("dialog", name="无尽模式排行榜")
        lb_dialog.wait_for()
        tabs = lb_dialog.locator("[role='tab']")
        self.assertEqual(tabs.count(), 7)
        survival_card = lb_dialog.locator(".lb-category-card.cat-survival")
        puzzle_card = lb_dialog.locator(".lb-category-card.cat-puzzle")
        self.assertEqual(survival_card.count(), 1)
        self.assertEqual(puzzle_card.count(), 1)
        self.assertEqual(survival_card.locator("[role='tab']").count(), 5)
        self.assertEqual(puzzle_card.locator("[role='tab']").count(), 2)
        self.assertEqual(lb_dialog.get_by_role("button", name="提交成绩").count(), 0)

        requested_modes: list[str] = []

        def on_req(req):
            if "/api/leaderboard?" in req.url:
                requested_modes.append(req.url.split("mode=")[-1].split("&")[0])

        page.on("request", on_req)
        for i in range(7):
            tabs.nth(i).click()
            page.wait_for_timeout(120)
        for mk in ALL_MODE_KEYS[1:]:
            self.assertIn(mk, requested_modes)
        lb_dialog.get_by_role("button", name="关闭").click()

        # Mobile Portrait (390x844): topbar above login card, alt links stacked vertically below
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(200)
        m_topbar = topbar.bounding_box()
        m_login = login_card.bounding_box()
        m_guest = guest_btn.bounding_box()
        m_sandbox = sandbox_link.bounding_box()
        self.assertIsNotNone(m_topbar)
        self.assertIsNotNone(m_login)
        self.assertIsNotNone(m_guest)
        self.assertIsNotNone(m_sandbox)
        self.assertLessEqual(m_topbar["y"] + m_topbar["height"], m_login["y"] + 1)
        self.assertLessEqual(m_login["y"] + m_login["height"], m_guest["y"] + 2)
        self.assertLessEqual(m_guest["y"] + m_guest["height"], m_sandbox["y"] + 2)

        page.screenshot(path=str(SCREENSHOT_DIR / "e2e-entry-mobile.png"), full_page=True)
        self._assert_clean_collectors(col)

    # ------------------------------------------------------------------
    # Test 8 — UI Polish: EN Leaderboard Alignment, Mobile Close Icon,
    #          ZH Login Error i18n, and Mobile Welcome Header Single-Row
    # ------------------------------------------------------------------
    def test_08_ui_polish_i18n_and_mobile_alignment(self) -> None:
        ctx = self._new_context(width=1280, height=800)
        page = ctx.new_page()
        col = self._attach_collectors(page)

        page.goto(f"{self.base_url}/", wait_until="networkidle")

        # Item #4: Invalid login shows Chinese error in zh mode
        page.locator("#login-user").fill("no_such_user_xyz")
        page.locator("#login-pass").fill("wrongpass123")
        page.locator(".home-login-card form.pvz-form button[type='submit']").click()
        err_box = page.locator(".home-login-card .pvz-error-box")
        err_box.wait_for(state="visible", timeout=5000)
        self.assertEqual(err_box.inner_text().strip(), "用户名或密码错误")
        self.assertTrue(
            all("401" in msg for msg in col["console_errors"]),
            f"Unexpected console errors on invalid login: {col['console_errors']}",
        )
        col["console_errors"].clear()

        # Mobile 375x812 logged-out ZH topbar: split alignment + icon-only Settings + visible lang-hint-popover
        page.set_viewport_size({"width": 375, "height": 812})
        page.wait_for_timeout(150)
        topbar = page.locator(".lobby-topbar")
        zh_lb_btn = topbar.get_by_role("button", name="无尽排行榜")
        zh_set_btn = topbar.get_by_role("button", name="设置")
        self.assertEqual(zh_set_btn.inner_text().strip(), "")
        zh_lb_box = zh_lb_btn.bounding_box()
        zh_set_box = zh_set_btn.bounding_box()
        home_card_box = page.locator(".home-login-card").bounding_box()
        hint_box = page.locator(".lang-hint-popover").bounding_box()
        self.assertIsNotNone(zh_lb_box)
        self.assertIsNotNone(zh_set_box)
        self.assertIsNotNone(home_card_box)
        self.assertIsNotNone(hint_box)
        self.assertLessEqual(abs(zh_set_box["width"] - 36.0), 2.0)
        self.assertLessEqual(abs(zh_set_box["height"] - 36.0), 2.0)
        zh_lb_cy = zh_lb_box["y"] + zh_lb_box["height"] / 2
        zh_set_cy = zh_set_box["y"] + zh_set_box["height"] / 2
        self.assertLessEqual(abs(zh_lb_cy - zh_set_cy), 4.0)
        self.assertLessEqual(abs(zh_lb_box["x"] - home_card_box["x"]), 2.5)
        self.assertLessEqual(
            abs((zh_set_box["x"] + zh_set_box["width"]) - (home_card_box["x"] + home_card_box["width"])),
            2.5,
        )
        self.assertGreaterEqual(hint_box["x"], 0.0)
        self.assertLessEqual(hint_box["x"] + hint_box["width"], 375.0)
        page.set_viewport_size({"width": 1280, "height": 800})
        page.wait_for_timeout(150)

        # Switch to English and check Desktop Leaderboard category card alignment (Item #2)
        topbar.get_by_role("button", name="设置").click()
        dlg = page.get_by_role("dialog", name="设置与操作说明")
        dlg.wait_for()
        dlg.get_by_role("button", name="English").click()
        en_dlg = page.get_by_role("dialog", name="Settings & Controls")
        en_dlg.wait_for()
        en_dlg.get_by_role("button", name="Close").click()
        en_dlg.wait_for(state="detached", timeout=5000)

        page.locator(".lobby-topbar").get_by_role("button", name="Endless Leaderboard").click()
        lb_dlg = page.get_by_role("dialog", name="Endless Leaderboard")
        lb_dlg.wait_for()
        lb_dlg.locator(".lb-table, .lb-empty:not(:has-text('Loading'))").wait_for(timeout=10000)
        surv_tabs_box = lb_dlg.locator(".cat-survival .cat-tabs").bounding_box()
        puz_tabs_box = lb_dlg.locator(".cat-puzzle .cat-tabs").bounding_box()
        self.assertIsNotNone(surv_tabs_box)
        self.assertIsNotNone(puz_tabs_box)
        self.assertLessEqual(abs(surv_tabs_box["y"] - puz_tabs_box["y"]), 2.0)

        # Item #3: Mobile 375x812 leaderboard close button stays on same row as title & uses icon
        page.set_viewport_size({"width": 375, "height": 812})
        page.wait_for_timeout(150)
        lb_title_box = lb_dlg.locator(".lb-header .pvz-title").bounding_box()
        lb_close_btn = lb_dlg.locator(".lb-header").get_by_role("button", name="Close")
        self.assertEqual(lb_close_btn.inner_text().strip(), "")
        lb_close_box = lb_close_btn.bounding_box()
        self.assertIsNotNone(lb_title_box)
        self.assertIsNotNone(lb_close_box)
        title_cy = lb_title_box["y"] + lb_title_box["height"] / 2
        close_cy = lb_close_box["y"] + lb_close_box["height"] / 2
        self.assertLessEqual(abs(title_cy - close_cy), 14.0)
        self.assertLessEqual(lb_title_box["x"] + lb_title_box["width"], lb_close_box["x"] + 2)
        lb_close_btn.click()
        lb_dlg.wait_for(state="detached", timeout=5000)

        # Item #6: Mobile 375x812 logged-in saves header keeps "+ New Save" on the same row (EN + long ZH)
        page.get_by_role("button", name="Need an account? Register").click()
        page.locator("#reg-user").fill("mobile_hdr_u1")
        page.locator("#reg-display").fill("Test")
        page.locator("#reg-pass").fill("pass1234")
        page.locator("#reg-pass2").fill("pass1234")
        page.locator("form.pvz-form button[type='submit']").click()
        page.locator(".saves-header").wait_for(state="visible", timeout=10000)

        welcome_box = page.locator(".saves-welcome").bounding_box()
        new_save_box = page.locator(".create-save-btn").bounding_box()
        self.assertIsNotNone(welcome_box)
        self.assertIsNotNone(new_save_box)
        self.assertLessEqual(welcome_box["x"] + welcome_box["width"], new_save_box["x"] + 2)
        welcome_cy = welcome_box["y"] + welcome_box["height"] / 2
        btn_cy = new_save_box["y"] + new_save_box["height"] / 2
        self.assertLessEqual(abs(welcome_cy - btn_cy), 14.0)

        # Logged-in EN mobile topbar: single-row no-wrap & left/right flush alignment across 360px, 375px, 430px
        for vw, vh in ((360, 780), (375, 812), (430, 932)):
            page.set_viewport_size({"width": vw, "height": vh})
            page.wait_for_timeout(150)
            lb_b = topbar.get_by_role("button", name="Endless Leaderboard").bounding_box()
            set_btn_en = topbar.get_by_role("button", name="Settings")
            self.assertEqual(set_btn_en.inner_text().strip(), "")
            set_b = set_btn_en.bounding_box()
            out_b = topbar.get_by_role("button", name="Log Out").bounding_box()
            hdr_b = page.locator(".saves-header").bounding_box()
            self.assertIsNotNone(lb_b)
            self.assertIsNotNone(set_b)
            self.assertIsNotNone(out_b)
            self.assertIsNotNone(hdr_b)
            cy_lb = lb_b["y"] + lb_b["height"] / 2
            cy_set = set_b["y"] + set_b["height"] / 2
            cy_out = out_b["y"] + out_b["height"] / 2
            self.assertLessEqual(abs(cy_lb - cy_set), 4.0)
            self.assertLessEqual(abs(cy_lb - cy_out), 4.0)
            self.assertLess(lb_b["x"] + lb_b["width"], set_b["x"])
            self.assertLess(set_b["x"] + set_b["width"], out_b["x"])
            self.assertLessEqual(out_b["x"] + out_b["width"], vw)
            self.assertLessEqual(abs(lb_b["x"] - hdr_b["x"]), 2.5)
            self.assertLessEqual(
                abs((out_b["x"] + out_b["width"]) - (hdr_b["x"] + hdr_b["width"])),
                2.5,
            )

        page.set_viewport_size({"width": 375, "height": 812})
        page.wait_for_timeout(150)

        # Long Chinese display name in Chinese mode must also stay single-row
        page.locator(".lobby-topbar").get_by_role("button", name="Settings").click()
        en_dlg2 = page.get_by_role("dialog", name="Settings & Controls")
        en_dlg2.wait_for()
        en_dlg2.get_by_role("button", name="简体中文").click()
        zh_dlg2 = page.get_by_role("dialog", name="设置与操作说明")
        zh_dlg2.wait_for()
        zh_dlg2.get_by_role("button", name="关闭").click()
        zh_dlg2.wait_for(state="detached", timeout=5000)
        page.get_by_role("button", name="退出登录").click()
        page.locator("#login-user").wait_for(timeout=10000)

        self._register_user_ui(page, "mobile_hdr_zh", "超级无敌向日葵大王测试用户名", "pass1234")
        zh_welcome_box = page.locator(".saves-welcome").bounding_box()
        zh_btn_box = page.locator(".create-save-btn").bounding_box()
        self.assertIsNotNone(zh_welcome_box)
        self.assertIsNotNone(zh_btn_box)
        self.assertLessEqual(zh_welcome_box["x"] + zh_welcome_box["width"], zh_btn_box["x"] + 2)
        zh_w_cy = zh_welcome_box["y"] + zh_welcome_box["height"] / 2
        zh_b_cy = zh_btn_box["y"] + zh_btn_box["height"] / 2
        self.assertLessEqual(abs(zh_w_cy - zh_b_cy), 14.0)

        # Logged-in ZH large phone (430x932): topbar flush left/right with saves header & single-row
        page.set_viewport_size({"width": 430, "height": 932})
        page.wait_for_timeout(150)
        zh_lb_b = topbar.get_by_role("button", name="无尽排行榜").bounding_box()
        zh_set_b = topbar.get_by_role("button", name="设置").bounding_box()
        zh_out_b = topbar.get_by_role("button", name="退出登录").bounding_box()
        zh_hdr_b = page.locator(".saves-header").bounding_box()
        self.assertIsNotNone(zh_lb_b)
        self.assertIsNotNone(zh_set_b)
        self.assertIsNotNone(zh_out_b)
        self.assertIsNotNone(zh_hdr_b)
        self.assertLessEqual(abs((zh_lb_b["y"] + zh_lb_b["height"] / 2) - (zh_set_b["y"] + zh_set_b["height"] / 2)), 4.0)
        self.assertLessEqual(abs((zh_lb_b["y"] + zh_lb_b["height"] / 2) - (zh_out_b["y"] + zh_out_b["height"] / 2)), 4.0)
        self.assertLessEqual(abs(zh_lb_b["x"] - zh_hdr_b["x"]), 2.5)
        self.assertLessEqual(
            abs((zh_out_b["x"] + zh_out_b["width"]) - (zh_hdr_b["x"] + zh_hdr_b["width"])),
            2.5,
        )

        self._assert_clean_collectors(col)


class PvzHubGameE2ETests(PvzHubBaseTestCase):
    __test__ = True

    def _open_autosave_test_game(self, origin: str = "from_zero"):
        ctx = self._new_context()
        registration = ctx.request.post(f"{self.base_url}/api/auth/register", data={
            "username": self._testMethodName.removeprefix("test_")[:24],
            "displayName": "自动存档测试",
            "password": "pass1234",
            "confirmPassword": "pass1234",
        })
        self.assertTrue(registration.ok, registration.text())
        created = ctx.request.post(f"{self.base_url}/api/saves", data={
            "name": "自动存档测试", "originType": origin,
        })
        self.assertTrue(created.ok, created.text())
        save_id = created.json()["save"]["id"]
        page = ctx.new_page()
        # Drive the app's interval without advancing the WASM game clock.
        page.add_init_script("""(() => {
            const start = window.setInterval;
            const stop = window.clearInterval;
            window.autosaves = new Map();
            window.setInterval = (callback, delay, ...args) => {
                if (delay !== 60000) return start(callback, delay, ...args);
                const id = start(() => {}, delay);
                autosaves.set(id, callback);
                return id;
            };
            window.clearInterval = id => { autosaves.delete(id); stop(id); };
            window.readAutosaveForTest = () => new Promise((resolve, reject) => {
                const open = indexedDB.open('pvz-hub-offline-v1', 1);
                open.onerror = () => reject(open.error);
                open.onsuccess = () => {
                    const db = open.result;
                    if (!db.objectStoreNames.contains('pendingSaves')) {
                        db.close();
                        resolve(null);
                        return;
                    }
                    const request = db.transaction('pendingSaves').objectStore('pendingSaves').getAll();
                    request.onsuccess = () => {
                        db.close();
                        const entry = request.result[0];
                        if (!entry) { resolve(null); return; }
                        const bytes = Uint8Array.from(atob(entry.files['user1.dat']), char => char.charCodeAt(0));
                        resolve({ coins: new DataView(bytes.buffer).getInt32(8, true), revision: entry.expectedRevision });
                    };
                    request.onerror = () => { db.close(); reject(request.error); };
                };
            });
        })()""")
        page.goto(f"{self.base_url}/play.html?saveId={save_id}")
        self._wait_player_ready(page)
        return ctx, page, save_id

    def _start_autosave_adventure(self, page: Page) -> None:
        self._click_canvas(page, 525, 150)
        page.wait_for_function("Module._pvzAdapterGetState(1) === 3", timeout=30000)

    def _set_board_clock(self, page: Page, mode: int, field_id: int, frames: int) -> str:
        saved = bytearray(page.evaluate("""mode => {
            Module._pvzAdapterSaveNow(0);
            return Array.from(Module.FS.readFile('/saves/userdata/game1_' + mode + '.v4'));
        }""", mode))
        self.assertEqual(struct.unpack_from("<I", saved, 24)[0], 1)  # board base chunk
        offset = 48  # file header, chunk header, wrapper field header, and blob size
        end = offset + struct.unpack_from("<I", saved, 44)[0]
        while offset < end:
            field, length = struct.unpack_from("<II", saved, offset)
            offset += 8
            if field == field_id:
                struct.pack_into("<i", saved, offset, frames)
                break
            offset += length
        else:
            self.fail(f"Missing V4 board field {field_id}")
        struct.pack_into("<I", saved, 20, zlib.crc32(saved[24:]))
        return base64.b64encode(saved).decode("ascii")

    def test_autosave_local_interval_background_and_resume(self) -> None:
        ctx, page, save_id = self._open_autosave_test_game()
        self._start_autosave_adventure(page)
        bundle_url = f"{self.base_url}/api/saves/{save_id}/bundle"
        uploads = []
        page.on("request", lambda req: uploads.append(req.url) if req.url == bundle_url and req.method == "PUT" else None)
        self.assertEqual(page.evaluate("autosaves.size"), 1)
        page.evaluate("autosaves.values().next().value()")
        page.locator(".save-title-pill + .pvz-badge", has_text="存在未上传修改").wait_for()
        self.assertEqual(ctx.request.get(bundle_url).json()["save"]["revision"], 1)

        page.evaluate("""() => {
            const saveNow = Module._pvzAdapterSaveNow;
            Module._pvzAdapterSaveNow = willExit => {
                const result = saveNow(willExit);
                const path = '/saves/userdata/user1.dat';
                const profile = Module.FS.readFile(path);
                new DataView(profile.buffer).setInt32(8, 321, true);
                Module.FS.writeFile(path, profile);
                return result;
            };
            Object.defineProperty(document, 'visibilityState', {configurable: true, value: 'hidden'});
            document.dispatchEvent(new Event('visibilitychange'));
        }""")
        page.wait_for_function("async () => (await readAutosaveForTest())?.coins === 321")
        self.assertEqual(page.evaluate("autosaves.size"), 0)
        page.evaluate("""() => {
            delete document.visibilityState;
            document.dispatchEvent(new Event('visibilitychange'));
        }""")
        self.assertEqual(page.evaluate("autosaves.size"), 1)
        self.assertEqual(uploads, [])
        page.reload()
        page.wait_for_url(f"{self.base_url}/")
        page.locator(".save-card", has_text="自动存档测试").get_by_role("button", name="加载游戏").click()
        page.get_by_role("button", name="继续使用本地未上传进度").click()
        self._wait_player_ready(page)
        self.assertTrue(page.evaluate("Module.FS.analyzePath('/saves/userdata/game1_0.v4').exists"))
        self.assertEqual(page.evaluate("""() => new DataView(
            Module.FS.readFile('/saves/userdata/user1.dat').buffer
        ).getInt32(8, true)"""), 321)
        self._start_autosave_adventure(page)
        self.assertEqual(ctx.request.get(bundle_url).json()["save"]["revision"], 1)
        self.assertEqual(uploads, [])

    def test_autosave_real_wasm_settlement(self) -> None:
        ctx, page, save_id = self._open_autosave_test_game()
        bundle_url = f"{self.base_url}/api/saves/{save_id}/bundle"
        self._start_autosave_adventure(page)
        # Prime the real engine's win fade-out in a V4 board fixture. The engine will
        # load it normally, complete the countdown, write the profile, and clear the board.
        initial = ctx.request.get(bundle_url).json()
        initial["files"]["game1_0.v4"] = self._set_board_clock(page, 0, 55, 90)  # fade-out counter
        seeded = ctx.request.put(bundle_url, data={
            "expectedRevision": 1,
            "lastActiveMode": "adventure",
            "files": initial["files"],
        })
        self.assertTrue(seeded.ok, seeded.text())
        page.reload()
        self._wait_player_ready(page)
        with page.expect_response(lambda res: res.url == bundle_url and res.request.method == "PUT") as uploaded:
            self._start_autosave_adventure(page)
            page.wait_for_function("Module._pvzAdapterGetState(7) > 0")
            self.assertEqual(page.evaluate("Module._pvzAdapterSaveNow(0)"), 2)
            page.locator("#canvas").focus()
            page.keyboard.press("Enter")
        self.assertTrue(uploaded.value.ok, uploaded.value.text())
        cloud = ctx.request.get(bundle_url).json()
        self.assertEqual(cloud["save"]["revision"], 3)
        self.assertEqual(struct.unpack_from("<i", base64.b64decode(cloud["files"]["user1.dat"]), 4)[0], 2)
        self.assertNotIn("game1_0.v4", cloud["files"])
        other = self._new_context()
        logged_in = other.request.post(f"{self.base_url}/api/auth/login", data={
            "username": self._testMethodName.removeprefix("test_")[:24], "password": "pass1234",
        })
        self.assertTrue(logged_in.ok, logged_in.text())
        other_page = other.new_page()
        other_page.goto(f"{self.base_url}/play.html?saveId={save_id}")
        self._wait_player_ready(other_page)
        self.assertEqual(other_page.evaluate("Module._pvzAdapterGetState(3)"), 2)

    def test_autosave_survival_intermediate_stage_stays_local(self) -> None:
        ctx, page, save_id = self._open_autosave_test_game("full_unlock")
        bundle_url = f"{self.base_url}/api/saves/{save_id}/bundle"

        def open_survival():
            self._click_canvas(page, 540, 395)
            page.wait_for_function("Module._pvzAdapterGetState(1) === 7")
            self._click_canvas(page, 90, 170)
            page.wait_for_function("Module._pvzAdapterGetState(0) === 1")

        open_survival()
        page.wait_for_timeout(8000 if self.use_swiftshader else 5500)
        for col, row in [(col, 0) for col in range(8)] + [(0, 1), (1, 1)]:
            self._click_canvas(page, 46 + col * 53, 148 + row * 70)
            page.wait_for_timeout(250)
        self._click_canvas(page, 230, 565)
        for _ in range(35):
            if page.evaluate("Module._pvzAdapterGetState(1)") == 3:
                break
            self._click_canvas(page, 305, 368)
            page.wait_for_timeout(400)
        self.assertEqual(page.evaluate("Module._pvzAdapterGetState(1)"), 3)

        initial = ctx.request.get(bundle_url).json()
        initial["files"]["game1_1.v4"] = self._set_board_clock(page, 1, 56, 45)  # next stage counter
        seeded = ctx.request.put(bundle_url, data={"expectedRevision": 1, "files": initial["files"]})
        self.assertTrue(seeded.ok, seeded.text())
        page.reload()
        self._wait_player_ready(page)
        uploads = []
        page.on("request", lambda req: uploads.append(req.url) if req.url == bundle_url and req.method == "PUT" else None)
        open_survival()
        page.locator("#canvas").focus()
        page.keyboard.press("Enter")
        page.wait_for_function("Module._pvzAdapterGetState(4) === 1")
        self.assertEqual(ctx.request.get(bundle_url).json()["save"]["revision"], 2)
        self.assertEqual(uploads, [])

    def test_autosave_slow_acknowledgement_and_manual_exit(self) -> None:
        ctx, page, save_id = self._open_autosave_test_game()
        bundle_url = f"{self.base_url}/api/saves/{save_id}/bundle"
        self._start_autosave_adventure(page)
        requests = []
        page.route(bundle_url, lambda route: requests.append(route) if route.request.method == "PUT" else route.continue_())
        page.evaluate("Module._pvzAdapterSaveNow(0); Module.onLevelSettled()")
        page.locator(".save-title-pill + .pvz-badge", has_text="正在同步").wait_for()
        self.assertEqual(len(requests), 1)

        # A newer mid-level snapshot and a duplicate notification arrive during the first PUT.
        page.evaluate("""() => {
            Module.onLevelSettled();
            const saveNow = Module._pvzAdapterSaveNow;
            Module._pvzAdapterSaveNow = willExit => {
                const result = saveNow(willExit);
                const path = '/saves/userdata/user1.dat';
                const profile = Module.FS.readFile(path);
                new DataView(profile.buffer).setInt32(8, willExit ? 457 : 456, true);
                Module.FS.writeFile(path, profile);
                return result;
            };
            autosaves.values().next().value();
        }""")
        page.wait_for_function("async () => (await readAutosaveForTest())?.coins === 456")
        self.assertEqual(len(requests), 1)
        requests[0].continue_()
        page.locator(".save-title-pill + .pvz-badge", has_text="存在未上传修改").wait_for()
        self.assertEqual(page.evaluate("readAutosaveForTest()"), {"coins": 456, "revision": 2})
        self.assertEqual(ctx.request.get(bundle_url).json()["save"]["revision"], 2)

        page.evaluate("Module.onLevelSettled()")
        page.locator(".save-title-pill + .pvz-badge", has_text="正在同步").wait_for()
        self.assertEqual(len(requests), 2)
        settings = self._open_player_settings(page)
        settings.get_by_role("button", name="保存并返回大厅").click()
        self._confirm_pvz_modal(page, "确认保存并返回")
        self.assertEqual(len(requests), 2)
        with page.expect_request(lambda req: req.url == bundle_url and req.method == "PUT") as manual:
            requests[1].continue_()
        self.assertEqual(manual.value.post_data_json["expectedRevision"], 3)
        page.wait_for_timeout(100)
        self.assertEqual(len(requests), 3)
        requests[2].continue_()
        page.wait_for_url(f"{self.base_url}/")
        cloud = ctx.request.get(bundle_url).json()
        self.assertEqual(struct.unpack_from("<i", base64.b64decode(cloud["files"]["user1.dat"]), 8)[0], 457)

    def test_autosave_retries_settlement_once_and_surfaces_conflict(self) -> None:
        ctx, page, save_id = self._open_autosave_test_game()
        bundle_url = f"{self.base_url}/api/saves/{save_id}/bundle"
        self._start_autosave_adventure(page)
        failed_puts = []

        def abort_put(route):
            if route.request.method == "PUT":
                failed_puts.append(route.request)
                route.abort()
            else:
                route.continue_()

        page.route(bundle_url, abort_put)
        with page.expect_event("requestfailed", predicate=lambda req: req.url == bundle_url):
            page.evaluate("Module._pvzAdapterSaveNow(0); Module.onLevelSettled()")
        pending = page.locator(".save-title-pill + .pvz-badge", has_text="存在未上传修改")
        pending.wait_for()
        with page.expect_event("requestfailed", predicate=lambda req: req.url == bundle_url):
            page.evaluate("window.dispatchEvent(new Event('online'))")
        pending.wait_for()
        page.evaluate("window.dispatchEvent(new Event('online'))")
        self.assertEqual(len(failed_puts), 2)
        page.unroute(bundle_url)

        remote = ctx.request.get(bundle_url).json()
        profile = bytearray(base64.b64decode(remote["files"]["user1.dat"]))
        struct.pack_into("<i", profile, 8, 777)
        remote["files"]["user1.dat"] = base64.b64encode(profile).decode("ascii")
        self.assertTrue(ctx.request.put(bundle_url, data={
            "expectedRevision": 1, "files": remote["files"],
        }).ok)
        page.evaluate("Module._pvzAdapterSaveNow(0); Module.onLevelSettled()")
        dialog = page.get_by_role("dialog").filter(has_text="检测到云端存档冲突")
        dialog.wait_for()
        dialog.get_by_role("button", name="保留双方").click()
        page.wait_for_url(lambda url: "/play.html?saveId=" in url and save_id not in url)
        saves = ctx.request.get(f"{self.base_url}/api/saves").json()["saves"]
        self.assertEqual(len(saves), 2)

    def test_seed_shortcuts_on_live_sandbox_board(self) -> None:
        page = self._new_context().new_page()
        page.goto(f"{self.base_url}/sandbox.html")
        self._wait_player_ready(page)
        canvas = page.locator("#canvas")

        def jump_to_level(level: int) -> None:
            page.get_by_role("button", name="沙盒工具").click()
            page.locator("#sb-level").select_option(str(level))
            page.get_by_role("button", name="跳转", exact=True).click()

        jump_to_level(3)
        page.wait_for_function("Module._gardenInspectChooser(-1) >= 0", timeout=65000)
        self.assertEqual(page.evaluate("Module._pvzSelectSeedSlot(0)"), 0)
        page.keyboard.press("1")

        # Dave preselects the first three cards. Fill slots 4–10 with a
        # non-catalog order, including sunflower to avoid the sun warning.
        selected = []
        for seed in (1, 39, 38, 37, 36, 34, 32, 29, 28, 26, 21, 18, 17, 13, 10, 8, 7, 6, 5, 4, 3, 0):
            page.wait_for_function("Module._gardenInspectChooser(-1) >= 0")
            if page.evaluate("Module._gardenInspectChooser(-1)") == 1:
                break
            pos = page.evaluate("(seed) => Module._gardenInspectChooser(seed)", seed)
            if pos >= 0:
                self._click_canvas(page, pos % 1024, pos // 1024)
                page.wait_for_function("(seed) => Module._gardenInspectChooser(seed) === -2", arg=seed)
                selected.append(seed)
        page.wait_for_function("Module._gardenInspectChooser(-1) === 1")
        self.assertEqual(len(selected), 7)
        self._click_canvas(page, 230, 565)
        page.wait_for_function("Module._gardenState(0) >= 0", timeout=65000)

        def plant_at(col: int, expected_seed: int) -> None:
            pos = page.evaluate("(col) => Module._gardenInspectCell(col, 2)", col)
            self.assertGreaterEqual(pos, 0)
            self._click_canvas(page, pos % 1024, pos // 1024)
            if expected_seed >= 0:
                page.wait_for_function(
                    "([col, seed]) => Module._gardenInspectPlant(col, 2) === seed",
                    arg=[col, expected_seed], timeout=5000,
                )
            else:
                page.wait_for_timeout(150)
                self.assertEqual(page.evaluate("(col) => Module._gardenInspectPlant(col, 2)", col), -1)

        page.evaluate("Module._gardenChange(0, 1000)")
        page.wait_for_function(
            "(seeds) => seeds.every(seed => Module._gardenInspectPacket(seed) >= 0)",
            arg=[selected[0], selected[1], selected[2], selected[-1]],
        )
        canvas.focus()
        page.keyboard.press("4")
        page.keyboard.press("5")  # Switch from slot 4 to slot 5.
        self.assertEqual(page.evaluate("(seed) => Module._gardenInspectPacket(seed)", selected[1]), -1)
        self.assertGreaterEqual(page.evaluate("(seed) => Module._gardenInspectPacket(seed)", selected[0]), 0)
        page.keyboard.press("5")
        plant_at(1, -1)
        self.assertEqual(page.evaluate("Module._gardenState(0)"), 1000)
        self.assertGreaterEqual(page.evaluate("(seed) => Module._gardenInspectPacket(seed)", selected[1]), 0)

        page.keyboard.down("5")
        page.keyboard.down("5")  # Auto-repeat while still held must not return the packet.
        page.keyboard.up("5")
        plant_at(1, selected[1])
        self.assertLess(page.evaluate("Module._gardenState(0)"), 1000)

        page.keyboard.press("4")
        page.keyboard.press("5")  # Slot 5 remains on cooldown.
        page.evaluate("Module._gardenChange(0, 0)")
        page.keyboard.press("6")
        page.evaluate("Module._gardenChange(0, 1000)")
        plant_at(2, selected[0])
        page.keyboard.press("0")
        page.keyboard.press("0")
        plant_at(4, -1)
        page.keyboard.press("0")
        plant_at(4, selected[-1])

        page.evaluate("Module._gardenChange(4, 1)")
        self.assertEqual(page.evaluate("Module._pvzSelectSeedSlot(5)"), 0)
        page.keyboard.press("6")
        page.evaluate("Module._gardenChange(4, 0)")
        plant_at(3, -1)

        dialog = self._open_player_settings(page)
        dialog.get_by_role("button", name="快捷键").click()
        canvas.focus()
        page.keyboard.press("6")
        dialog.locator("#pvz-music-slider").focus()
        page.keyboard.press("6")
        dialog.get_by_role("button", name="关闭").click()
        self.assertTrue(canvas.evaluate("(canvas) => canvas === document.activeElement"))
        plant_at(3, -1)
        page.keyboard.press("Shift+6")
        plant_at(3, -1)
        page.keyboard.press("Numpad6")  # Playwright sends ArrowRight with Num Lock off.
        plant_at(3, -1)
        dialog = self._open_player_settings(page)
        dialog.get_by_role("button", name="网页全屏", exact=False).click()
        page.wait_for_function("document.fullscreenElement !== null")
        dialog.get_by_role("button", name="关闭").click()
        keypad = page.context.new_cdp_session(page)

        def press_keypad_six() -> None:
            for event_type in ("rawKeyDown", "keyUp"):
                keypad.send("Input.dispatchKeyEvent", {
                    "type": event_type,
                    "key": "6",
                    "code": "Numpad6",
                    "windowsVirtualKeyCode": 102,
                    "isKeypad": True,
                })

        press_keypad_six()
        press_keypad_six()
        plant_at(3, -1)
        press_keypad_six()
        plant_at(3, selected[2])

        # Exercise the touch path using the next available card and an empty tile.
        slot = page.evaluate("(seed) => Module._gardenInspectPacket(seed)", selected[3])
        tile = page.evaluate("Module._gardenInspectCell(5, 2)")
        self.assertGreaterEqual(slot, 0)
        self.assertGreaterEqual(tile, 0)
        box = canvas.bounding_box()
        self.assertIsNotNone(box)
        keypad.send("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 1})
        for pos in (slot, tile):
            point = {
                "x": box["x"] + (pos % 1024) * box["width"] / 800,
                "y": box["y"] + (pos // 1024) * box["height"] / 600,
            }
            keypad.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [point]})
            keypad.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        page.wait_for_function(
            "(seed) => Module._gardenInspectPlant(5, 2) === seed", arg=selected[3], timeout=5000,
        )

        page.goto(f"{self.base_url}/sandbox.html")
        self._wait_player_ready(page)
        jump_to_level(5)
        for _ in range(65):
            if page.evaluate("Module._pvzAdapterGetState(1)") == 3:
                break
            page.keyboard.press("Enter")
            page.wait_for_timeout(500)
        self.assertEqual(page.evaluate("Module._pvzAdapterGetState(1)"), 3)
        self.assertEqual(page.evaluate("Module._pvzSelectSeedSlot(0)"), 0)

    def test_seed_shortcut_in_official_adventure(self) -> None:
        page = self._new_context().new_page()
        page.goto(f"{self.base_url}/play.html?guest=1")
        self._wait_player_ready(page)
        self._click_canvas(page, 525, 150)
        page.wait_for_function("Module._pvzAdapterGetState(1) === 3", timeout=30000)
        page.evaluate("""() => {
            const selectSeedSlot = Module._pvzSelectSeedSlot;
            Module._pvzSelectSeedSlot = slot => {
                window.selectedSeedSlot = selectSeedSlot(slot);
                return window.selectedSeedSlot;
            };
        }""")
        page.locator("#canvas").focus()
        page.keyboard.press("1")
        self.assertEqual(page.evaluate("window.selectedSeedSlot"), 1)

    def test_seed_shortcuts_in_i_zombie(self) -> None:
        page = self._new_context().new_page()

        def open_puzzle(mode: int, x: int, y: int) -> None:
            page.goto(f"{self.base_url}/sandbox.html")
            self._wait_player_ready(page)
            self._click_canvas(page, 535, 310)
            page.wait_for_function("Module._pvzAdapterGetState(1) === 7")
            self._click_canvas(page, x, y)
            page.wait_for_function("(mode) => Module._pvzAdapterGetState(0) === mode", arg=mode)
            page.locator("#canvas").focus()
            for _ in range(60):
                if page.evaluate("Module._gardenState(0)") >= 0:
                    break
                page.keyboard.press("Enter")
                page.wait_for_timeout(500)
            self.assertGreaterEqual(page.evaluate("Module._gardenState(0)"), 0)
            page.evaluate("""() => {
                const select = Module._pvzSelectSeedSlot;
                window.seedKeys = [];
                Module._pvzSelectSeedSlot = slot => {
                    const handled = select(slot);
                    seedKeys.push([slot, handled]);
                    return handled;
                };
            }""")

        def sun() -> int:
            return page.evaluate("Module._gardenState(0)")

        def wait_for_game_input() -> None:
            # WASM processes mouse input on its frame loop.
            page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")

        open_puzzle(61, 90, 380)
        self.assertEqual(sun(), 150)
        page.keyboard.press("1")
        page.keyboard.press("1")
        self._click_canvas(page, 560, 320)
        wait_for_game_input()
        self.assertEqual(sun(), 150)
        page.keyboard.press("1")
        page.keyboard.press("2")
        page.keyboard.press("3")  # The football zombie costs 175 sun.
        page.keyboard.press("4")  # This puzzle has only three slots.
        self.assertEqual(page.evaluate("seedKeys"), [[0, 1], [0, 1], [0, 1], [1, 1], [2, 0], [3, 0]])
        self.assertEqual(sun(), 150)
        self._click_canvas(page, 240, 320)  # Plant side of the line.
        wait_for_game_input()
        self.assertEqual(sun(), 150)
        self._click_canvas(page, 560, 320)
        page.wait_for_function("Module._gardenState(0) === 25")

        # The V4 save records the spawned zombie in chunk 2, field 100.
        snapshot = bytes(page.evaluate("""() => {
            Module._pvzAdapterSaveNow(0);
            return Array.from(Module.FS.readFile('/saves/userdata/game1_61.v4'));
        }"""))
        self.assertTrue(snapshot.startswith(b"PVZP_SAVE4"))
        board_chunk_size = struct.unpack_from("<I", snapshot, 28)[0]
        zombie_chunk = 32 + board_chunk_size
        self.assertEqual(struct.unpack_from("<I", snapshot, zombie_chunk)[0], 2)
        zombie_array = zombie_chunk + 20
        used_slots = struct.unpack_from("<I", snapshot, zombie_array + 4)[0]
        zombie_types = []
        item = zombie_array + 20
        for _ in range(used_slots):
            _, item_size = struct.unpack_from("<II", snapshot, item)
            field = item + 8
            item = field + item_size
            while field < item:
                field_id, field_size = struct.unpack_from("<II", snapshot, field)
                field += 8
                if field_id == 100:
                    zombie_types.append(struct.unpack_from("<i", snapshot, field)[0])
                field += field_size
        self.assertEqual(zombie_types, [4])  # ZOMBIE_PAIL

        open_puzzle(70, 710, 507)
        self.assertEqual(page.evaluate("Module._gardenChange(0, 500)"), 1)
        for key in ("1", "9", "0", "9", "9"):
            page.keyboard.press(key)
        self.assertEqual(page.evaluate("seedKeys"), [[0, 1], [8, 1], [9, 0], [8, 1], [8, 1]])
        self.assertEqual(sun(), 500)
        self._click_canvas(page, 560, 320)
        page.wait_for_function("Module._gardenState(0) === 150")

    # ------------------------------------------------------------------
    # Test 3 — Account A & B Isolation + From-Zero & Full-Unlock + Mid-level Save
    # ------------------------------------------------------------------
    def test_03_accounts_isolation_full_unlock_and_midlevel_save(self) -> None:
        ctx = self._new_context(width=1280, height=800)
        page = ctx.new_page()
        col = self._attach_collectors(page)

        page.goto(f"{self.base_url}/", wait_until="networkidle")
        self._register_user_ui(page, "acct_a_e2e", "玩家Alpha", "pass1234")

        self._create_save_ui(page, "我的冒险", "from_zero")
        time.sleep(1.1)
        self._create_save_ui(page, "泳池挑战档", "full_unlock")

        zero_card = page.locator(".save-card", has_text="我的冒险")
        full_card = page.locator(".save-card", has_text="泳池挑战档")
        self.assertIn("从零创建", zero_card.inner_text())
        self.assertIn("全解锁创建", full_card.inner_text())

        # Refresh stays logged in
        page.reload(wait_until="networkidle")
        self.assertIn("玩家Alpha", page.locator(".saves-header").inner_text())
        self.assertEqual(page.locator(".save-card").count(), 2)

        # Load full_unlock save into /play.html
        full_card.get_by_role("button", name="加载游戏").click()
        page.wait_for_url("**/play.html?saveId=*")
        self._wait_player_ready(page)
        self.assertEqual(page.title(), "植物大战僵尸")
        self._assert_sunflower_favicon(page)

        # Desktop (has_touch=False): touch-only cancel-held FAB must not appear, toolbar must not show cancelAction
        self.assertEqual(page.locator(".cancel-held-fab").count(), 0)
        toolbar = page.locator(".player-toolbar")
        toolbar_text = toolbar.inner_text()
        self.assertNotIn("取消操作", toolbar_text)
        self.assertNotIn("取消手持", toolbar_text)
        self._assert_player_toolbar_palette(page, is_guest=False)

        # Toolbar collapse & expand on desktop
        canvas_container = page.locator("#canvas-container")
        self.assertTrue(toolbar.is_visible())
        height_before = canvas_container.bounding_box()["height"]
        toolbar.get_by_role("button", name="收起").click()
        toolbar.wait_for(state="hidden", timeout=5000)
        expand_fab = page.locator(".toolbar-expand-fab")
        expand_fab.wait_for(state="visible", timeout=5000)
        self.assertEqual(expand_fab.inner_text().strip(), "")
        self.assertEqual(expand_fab.get_attribute("aria-label"), "工具栏")
        page.wait_for_timeout(100)
        height_after = canvas_container.bounding_box()["height"]
        self.assertGreater(height_after, height_before)
        expand_fab.click()
        toolbar.wait_for(state="visible", timeout=5000)

        # Pure MEMFS check (no /pvz-browser-goty IDBFS)
        dbs = page.evaluate("async () => indexedDB.databases ? (await indexedDB.databases()).map(d => d.name) : []")
        self.assertNotIn("/pvz-browser-goty", dbs)

        # Official gating check
        self.assertEqual(page.evaluate("() => Module._gardenChange(0, 9990)"), 0)
        self.assertEqual(page.evaluate("() => Module._gardenState(0)"), -1)

        # Verify user1.dat in MEMFS has 0 achievements and 0 endless records
        user1_bytes = bytes(page.evaluate("() => Array.from(Module.FS.readFile('/saves/userdata/user1.dat'))"))
        self.assertEqual(len(user1_bytes), 886)
        records = struct.unpack_from("<100I", user1_bytes, 0x0010)
        achievements = struct.unpack_from("<20H", user1_bytes, 0x0334)
        self.assertEqual(sum(1 for r in records if r != 0), 0)
        self.assertEqual(sum(1 for a in achievements if a != 0), 0)

        # Navigate to Survival screen (SCENE_CHALLENGE = 7)
        for _ in range(12):
            self._click_canvas(page, 540, 395)
            page.wait_for_timeout(450)
            if page.evaluate("() => Module._pvzAdapterGetState(1)") == 7:
                break
        self.assertEqual(page.evaluate("() => Module._pvzAdapterGetState(1)"), 7)
        page.wait_for_timeout(800)
        page.screenshot(path=str(SCREENSHOT_DIR / "e2e-player-zh.png"))

        # Enter Survival Pool Endless (Row 2 Col 2: centered at x=400, y=450)
        for cx, cy in [(400, 450), (400, 435), (400, 470)]:
            self._click_canvas(page, cx, cy)
            page.wait_for_timeout(650)
            if page.evaluate("() => Module._pvzAdapterGetState(0)") == 13:
                break
        self.assertEqual(page.evaluate("() => Module._pvzAdapterGetState(0)"), 13)
        for _ in range(25):
            if page.evaluate("() => Module._pvzAdapterGetState(1)") in (2, 3):
                break
            page.wait_for_timeout(300)
        self.assertIn(page.evaluate("() => Module._pvzAdapterGetState(1)"), (2, 3))

        # Wait for the camera pan and card tray animation before clicking cards.
        page.wait_for_timeout(8000 if self.use_swiftshader else 5500)

        # Select 10 daytime/pool seeds (Row 0 cols 0..7 + Row 2 cols 0..3: Lily Pad, Squash, Threepeater, Tangle Kelp)
        seed_coords = [(46 + c * 53, 148) for c in range(8)] + [
            (46 + c * 53, 148 + 2 * 70) for c in range(4)
        ]
        for sx, sy in seed_coords:
            self._click_canvas(page, sx, sy)
            page.wait_for_timeout(250)
        page.wait_for_timeout(400)
        self._click_canvas(page, 230, 565)
        page.wait_for_timeout(600)
        # If a confirmation dialog appears ("Yes" button on dialog) or still in SCENE_LEVEL_INTRO, wait/confirm
        for _ in range(35):
            if page.evaluate("() => Module._pvzAdapterGetState(1)") == 3:
                break
            self._click_canvas(page, 305, 368)
            page.wait_for_timeout(400)
        self.assertEqual(page.evaluate("() => Module._pvzAdapterGetState(1)"), 3)
        self.assertEqual(page.evaluate("() => Module._pvzAdapterGetState(8)"), 1)  # NeedSaveGame()

        # The second slot is the sunflower, affordable with the starting 50 sun.
        page.evaluate("""() => {
            const select = Module._pvzSelectSeedSlot;
            Module._pvzSelectSeedSlot = slot => {
                const handled = select(slot);
                window.survivalSeedKey = [slot, handled];
                return handled;
            };
        }""")
        page.locator("#canvas").focus()
        page.keyboard.press("2")
        self.assertEqual(page.evaluate("window.survivalSeedKey"), [1, 1])
        page.keyboard.press("2")

        # Verify _pvzAdapterSaveNow(0) succeeds (1)
        self.assertEqual(page.evaluate("() => Module._pvzAdapterSaveNow(0)"), 1)
        self.assertTrue(page.evaluate("() => Module.FS.analyzePath('/saves/userdata/game1_13.v4').exists"))

        time.sleep(1.1)
        # Click [保存进度] -> [取消] first: dialog closes cleanly without save toast or PUT upload
        saves_before = ctx.request.get(f"{self.base_url}/api/saves").json()["saves"]
        pool_before = next(s for s in saves_before if s["name"] == "泳池挑战档")

        save_puts: list[str] = []

        def on_save_put(req):
            if "/api/saves/" in req.url and req.method == "PUT":
                save_puts.append(req.url)

        page.on("request", on_save_put)
        settings_dlg = self._open_player_settings(page)
        self._assert_settings_header_fullscreen_left_of_close(settings_dlg)
        settings_dlg.get_by_role("button", name="保存进度").click()
        settings_dlg.wait_for(state="detached", timeout=5000)
        self._confirm_pvz_modal(page, "取消", wait_detached=True)
        page.wait_for_timeout(400)
        self.assertEqual(save_puts, [])
        self.assertEqual(page.locator(".player-toast").count(), 0)

        # Open Settings Hub -> [保存进度] -> [确认保存] and verify cloud saved status + server timestamp
        settings_dlg = self._open_player_settings(page)
        settings_dlg.get_by_role("button", name="保存进度").click()
        settings_dlg.wait_for(state="detached", timeout=5000)
        self._confirm_pvz_modal(page, "确认保存")
        page.locator(".player-toast", has_text="进度已保存到云端").wait_for(timeout=10000)
        self.assertEqual(len(save_puts), 1)
        self.assertIn("云端已保存", page.locator(".player-toolbar").inner_text())

        saves_after = ctx.request.get(f"{self.base_url}/api/saves").json()["saves"]
        pool_after = next(s for s in saves_after if s["name"] == "泳池挑战档")
        self.assertNotEqual(pool_after["savedAt"], pool_before["savedAt"])
        self.assertEqual(pool_after["summaryMode"], "survival_pool")

        # Open Settings Hub -> [保存并返回大厅] -> [确认保存并返回]
        settings_dlg = self._open_player_settings(page)
        settings_dlg.get_by_role("button", name="保存并返回大厅").click()
        settings_dlg.wait_for(state="detached", timeout=5000)
        self._confirm_pvz_modal(page, "确认保存并返回")
        page.wait_for_url(f"{self.base_url}/")
        page.locator(".saves-lobby").wait_for(timeout=10000)

        cards = page.locator(".save-card")
        self.assertEqual(cards.count(), 2)
        self.assertIn("泳池挑战档", cards.nth(0).inner_text())
        self.assertIn("生存无尽：泳池", cards.nth(0).inner_text())

        # Re-open "我的冒险" and return WITHOUT saving -> savedAt & sort order MUST NOT change
        adv_before = next(s for s in saves_after if s["name"] == "我的冒险")
        cards.nth(1).get_by_role("button", name="加载游戏").click()
        page.wait_for_url("**/play.html?saveId=*")
        self._wait_player_ready(page)

        page.goto(f"{self.base_url}/", wait_until="networkidle")
        page.locator(".saves-lobby").wait_for(timeout=10000)
        saves_after_no_save = ctx.request.get(f"{self.base_url}/api/saves").json()["saves"]
        adv_after = next(s for s in saves_after_no_save if s["name"] == "我的冒险")
        self.assertEqual(adv_after["savedAt"], adv_before["savedAt"])
        self.assertIn("泳池挑战档", page.locator(".save-card").nth(0).inner_text())

        # Logout -> Register Account B in SAME browser context -> Account B sees 0 saves
        self._assert_logout_button_style(page)
        page.get_by_role("button", name="退出登录").click()
        page.locator("#login-user").wait_for(timeout=10000)
        self._register_user_ui(page, "acct_b_e2e", "玩家Beta", "pass1234")
        self.assertEqual(page.locator(".save-card").count(), 0)
        self.assertIn("还没有云端存档", page.locator(".empty-saves-panel").inner_text())

        self._assert_clean_collectors(col)

    # ------------------------------------------------------------------
    # Test 4 — Guest Mode Zero Persistence
    # ------------------------------------------------------------------
    def test_04_guest_mode_zero_persistence(self) -> None:
        ctx = self._new_context(width=1280, height=800)
        page = ctx.new_page()
        col = self._attach_collectors(page)

        page.goto(f"{self.base_url}/", wait_until="networkidle")
        page.get_by_role("button", name="游客体验", exact=False).click()
        page.locator(".guest-picker-wrap").wait_for()
        page.locator(".guest-grid .entry-card", has_text="全解锁体验").locator("a.card-cta").click()
        page.wait_for_url("**/play.html?guest=1&preset=full_unlock")

        self.assertTrue(page.locator(".guest-pill", has_text="游客模式：进度不会保存").is_visible())
        self.assertEqual(page.get_by_role("button", name="保存进度").count(), 0)
        self.assertEqual(page.get_by_role("button", name="保存并返回大厅").count(), 0)

        self._wait_player_ready(page)
        self.assertEqual(page.title(), "植物大战僵尸")
        self._assert_sunflower_favicon(page)
        self.assertEqual(page.locator(".cancel-held-fab").count(), 0)
        self._assert_player_toolbar_palette(page, is_guest=True)
        self.assertEqual(page.evaluate("() => Module._gardenChange(0, 9990)"), 0)

        # Navigate back to Lobby via Settings Hub -> PvZ confirmation modal & verify zero IndexedDB entries and no saves
        settings_dlg = self._open_player_settings(page)
        self._assert_settings_header_fullscreen_left_of_close(settings_dlg)
        self.assertEqual(settings_dlg.get_by_role("button", name="保存进度").count(), 0)
        self.assertEqual(settings_dlg.get_by_role("button", name="保存并返回大厅").count(), 0)
        settings_dlg.get_by_role("button", name="返回首页").click()
        settings_dlg.wait_for(state="detached", timeout=5000)
        self._confirm_pvz_modal(page, "确认返回")
        page.wait_for_url(f"{self.base_url}/")
        page.locator("#login-user").wait_for(timeout=10000)

        offline_count = page.evaluate(
            """async () => {
                const dbs = indexedDB.databases ? await indexedDB.databases() : [];
                if (!dbs.some(d => d.name === 'pvz-hub-offline-v1')) return 0;
                return await new Promise((resolve, reject) => {
                    const req = indexedDB.open('pvz-hub-offline-v1', 1);
                    req.onsuccess = () => {
                        const db = req.result;
                        if (!db.objectStoreNames.contains('pendingSaves')) { db.close(); resolve(0); return; }
                        const tx = db.transaction('pendingSaves', 'readonly');
                        const c = tx.objectStore('pendingSaves').count();
                        c.onsuccess = () => { db.close(); resolve(c.result); };
                        c.onerror = () => { db.close(); reject(c.error); };
                    };
                    req.onerror = () => reject(req.error);
                });
            }"""
        )
        self.assertEqual(offline_count, 0)

        # Verify /sandbox.html: minimalist 3-button icon-only toolbar, no Fusion mode anywhere, and .sandbox-modifiers-hint visible on Main Menu
        page.goto(f"{self.base_url}/sandbox.html", wait_until="networkidle")
        self._wait_player_ready(page)
        self.assertEqual(page.title(), "植物大战僵尸")
        self._assert_sunflower_favicon(page)
        self.assertEqual(page.locator(".cancel-held-fab").count(), 0)
        self._assert_player_toolbar_palette(page, is_sandbox=True)
        page.get_by_role("button", name="沙盒工具").click()
        tools_dlg = page.get_by_role("dialog")
        tools_dlg.wait_for(timeout=10000)
        self.assertNotIn("杂交模式", page.locator("body").inner_text())
        mod_hint = tools_dlg.locator(".sandbox-modifiers-hint")
        self.assertTrue(mod_hint.is_visible())
        self.assertIn("战斗修改器", mod_hint.inner_text())
        tools_dlg.get_by_role("button", name="关闭").click()

        # Portrait mobile context (390x844, has_touch=True) in /play.html: 如何全屏 left of 知道了 -> MobileFullscreenModal
        m_ctx = self._new_context(width=390, height=844, has_touch=True)
        m_page = m_ctx.new_page()
        m_col = self._attach_collectors(m_page)
        m_page.goto(f"{self.base_url}/play.html?guest=1&preset=full_unlock", wait_until="domcontentloaded")
        self._assert_portrait_fullscreen_guide(m_page)
        self._assert_clean_collectors(m_col)

        self._assert_clean_collectors(col)

    # ------------------------------------------------------------------
    # Test 5 — New-Record Toast + Unified Leaderboard + EN<->ZH Switch
    # ------------------------------------------------------------------
    def test_05_new_record_toast_unified_leaderboard_and_lang_switch(self) -> None:
        ctx = self._new_context(width=1280, height=800)
        page = ctx.new_page()
        col = self._attach_collectors(page)

        page.goto(f"{self.base_url}/", wait_until="networkidle")
        self._register_user_ui(page, "lb_user_a", "榜一A", "pass1234")
        user_a = ctx.request.get(f"{self.base_url}/api/auth/me").json()["user"]

        self._create_save_ui(page, "A全解锁冲榜", "full_unlock")
        self._create_save_ui(page, "A从零档案", "from_zero")
        saves_a = ctx.request.get(f"{self.base_url}/api/saves").json()["saves"]
        full_save = next(s for s in saves_a if s["name"] == "A全解锁冲榜")
        zero_save = next(s for s in saves_a if s["name"] == "A从零档案")

        # Seed a pending local save in pvz-hub-offline-v1 with 15 flags on survival_pool (0x0040)
        bundle = ctx.request.get(f"{self.base_url}/api/saves/{full_save['id']}/bundle").json()
        u1 = bytearray(base64.b64decode(bundle["files"]["user1.dat"]))
        struct.pack_into("<I", u1, 0x0040, 15)
        bundle["files"]["user1.dat"] = base64.b64encode(bytes(u1)).decode("ascii")

        page.evaluate(
            """async ([userId, saveId, rev, files]) => {
                await new Promise((resolve, reject) => {
                    const req = indexedDB.open('pvz-hub-offline-v1', 1);
                    req.onupgradeneeded = () => {
                        const db = req.result;
                        if (!db.objectStoreNames.contains('pendingSaves')) {
                            const store = db.createObjectStore('pendingSaves', { keyPath: ['userId', 'saveId'] });
                            store.createIndex('byUser', 'userId', { unique: false });
                        }
                    };
                    req.onsuccess = () => {
                        const db = req.result;
                        const tx = db.transaction('pendingSaves', 'readwrite');
                        tx.objectStore('pendingSaves').put({
                            userId, saveId, originType: 'full_unlock',
                            expectedRevision: rev, lastActiveMode: 'survival_pool',
                            files, contentSha256: 'seeded', updatedAt: new Date().toISOString()
                        });
                        tx.oncomplete = () => { db.close(); resolve(true); };
                        tx.onerror = () => { db.close(); reject(tx.error); };
                    };
                    req.onerror = () => reject(req.error);
                });
            }""",
            [user_a["id"], full_save["id"], bundle["save"]["revision"], bundle["files"]],
        )

        # Reload Lobby -> see pending badge -> click Load -> choose Resume Local Unsynced
        page.reload(wait_until="networkidle")
        full_card = page.locator(".save-card", has_text="A全解锁冲榜")
        self.assertIn("存在未上传修改", full_card.inner_text())
        full_card.get_by_role("button", name="加载游戏").click()
        page.get_by_role("button", name="继续使用本地未上传进度").click()
        page.wait_for_url("**/play.html?saveId=*&usePending=1")
        self._wait_player_ready(page)

        # Open Settings Hub -> [保存进度] -> [确认保存] -> triggers PUT /api/saves/:id/bundle -> new-record toast!
        settings_dlg = self._open_player_settings(page)
        settings_dlg.get_by_role("button", name="保存进度").click()
        settings_dlg.wait_for(state="detached", timeout=5000)
        self._confirm_pvz_modal(page, "确认保存")
        rec_toast = page.locator(".record-toast")
        rec_toast.wait_for(timeout=10000)
        self.assertIn("检测到新纪录", rec_toast.inner_text())
        self.assertIn("15 旗", rec_toast.inner_text())
        rec_toast.get_by_role("button", name="确认提交").click()
        page.locator(".player-toast", has_text="第 1 名").wait_for(timeout=10000)

        # Return to Lobby and register User B with a from_zero save (10 flags) for unified ranking check
        page.goto(f"{self.base_url}/", wait_until="networkidle")
        self._assert_logout_button_style(page)
        page.get_by_role("button", name="退出登录").click()
        page.locator("#login-user").wait_for(timeout=10000)
        self._register_user_ui(page, "lb_user_b", "榜二B", "pass1234")
        self._create_save_ui(page, "B从零冲榜", "from_zero")
        save_b = ctx.request.get(f"{self.base_url}/api/saves").json()["saves"][0]
        b_bundle = ctx.request.get(f"{self.base_url}/api/saves/{save_b['id']}/bundle").json()
        u1_b = bytearray(base64.b64decode(b_bundle["files"]["user1.dat"]))
        struct.pack_into("<I", u1_b, 0x0040, 10)
        b_bundle["files"]["user1.dat"] = base64.b64encode(bytes(u1_b)).decode("ascii")
        put_res = ctx.request.put(
            f"{self.base_url}/api/saves/{save_b['id']}/bundle",
            data=json.dumps({"expectedRevision": save_b["revision"], "files": b_bundle["files"]}),
            headers={"Content-Type": "application/json"},
        )
        self.assertEqual(put_res.status, 200)
        sub_res = ctx.request.post(
            f"{self.base_url}/api/leaderboard/submit",
            data=json.dumps({"saveId": save_b["id"], "modeKey": "survival_pool"}),
            headers={"Content-Type": "application/json"},
        )
        self.assertEqual(sub_res.status, 200)
        self.assertEqual(sub_res.json()["rank"], 2)

        # Log back into Account A, delete "A全解锁冲榜", verify Leaderboard preserves its 15-flag record!
        self._assert_logout_button_style(page)
        page.get_by_role("button", name="退出登录").click()
        page.locator("#login-user").wait_for(timeout=10000)
        self._login_user_ui(page, "lb_user_a", "pass1234")

        target_card = page.locator(".save-card", has_text="A全解锁冲榜")
        target_card.get_by_role("button", name="更多").click()
        target_card.get_by_role("button", name="删除存档").click()
        del_modal = page.locator(".pvz-modal-card", has_text="确认删除存档")
        self.assertIn("删除后将保留该存档已提交的排行榜成绩", del_modal.inner_text())
        del_modal.get_by_role("button", name="删除存档").click()
        page.locator(".save-card", has_text="A全解锁冲榜").wait_for(state="detached", timeout=10000)

        page.locator(".lobby-topbar").get_by_role("button", name="无尽排行榜").click()
        lb_dialog = page.get_by_role("dialog", name="无尽模式排行榜")
        lb_dialog.wait_for()
        lb_dialog.locator(".lb-table").wait_for(timeout=10000)
        rows = lb_dialog.locator("tbody tr")
        self.assertEqual(rows.count(), 2)
        self.assertIn("榜一A", rows.nth(0).inner_text())
        self.assertIn("全解锁创建", rows.nth(0).inner_text())
        self.assertIn("15 旗", rows.nth(0).inner_text())
        self.assertIn("榜二B", rows.nth(1).inner_text())
        self.assertIn("从零创建", rows.nth(1).inner_text())
        self.assertIn("10 旗", rows.nth(1).inner_text())
        lb_dialog.get_by_role("button", name="关闭").click()

        # Language Switch In-Game: zh -> en -> Save & Return -> Lobby in EN -> reload in EN (lang-en)
        page.locator(".save-card", has_text="A从零档案").get_by_role("button", name="加载游戏").click()
        page.wait_for_url("**/play.html?saveId=*")
        self._wait_player_ready(page)

        settings_dlg = self._open_player_settings(page)
        settings_dlg.get_by_role("button", name="English").click()
        settings_dlg.get_by_role("button", name="保存并返回大厅以应用语言").click()
        page.wait_for_url(f"{self.base_url}/")
        page.locator(".saves-lobby").wait_for(timeout=10000)
        self.assertIn("Welcome back", page.locator(".saves-header").inner_text())
        self.assertIn("From Zero", page.locator(".save-card", has_text="A从零档案").inner_text())

        en_requests: list[str] = []
        page.on("request", lambda r: en_requests.append(r.url) if "lang-" in r.url else None)
        page.locator(".save-card", has_text="A从零档案").get_by_role("button", name="Load Game").click()
        page.wait_for_url("**/play.html?saveId=*")
        self._wait_player_ready(page)
        self.assertTrue(any("lang-en-" in u for u in en_requests), f"Expected lang-en request, got {en_requests}")
        self._assert_player_toolbar_palette(page, lang="en")

        # Reset language back to zh in Lobby
        page.goto(f"{self.base_url}/", wait_until="networkidle")
        page.locator(".lobby-topbar").get_by_role("button", name="Settings").click()
        page.get_by_role("dialog", name="Settings & Controls").get_by_role("button", name="简体中文").click()
        page.get_by_role("dialog", name="设置与操作说明").get_by_role("button", name="关闭").click()

        self._assert_clean_collectors(col)

    # ------------------------------------------------------------------
    # Test 6 — Offline Queue & 409 Conflict Copy
    # ------------------------------------------------------------------
    def test_06_offline_queue_and_409_conflict_copy(self) -> None:
        ctx = self._new_context(width=1280, height=800)
        page = ctx.new_page()
        col = self._attach_collectors(page)

        page.goto(f"{self.base_url}/", wait_until="networkidle")
        self._register_user_ui(page, "offline_u1", "离线玩家", "pass1234")
        self._assert_logout_button_style(page)
        user = ctx.request.get(f"{self.base_url}/api/auth/me").json()["user"]
        self._create_save_ui(page, "冲突测试档", "from_zero")
        save_obj = ctx.request.get(f"{self.base_url}/api/saves").json()["saves"][0]

        page.locator(".save-card", has_text="冲突测试档").get_by_role("button", name="加载游戏").click()
        page.wait_for_url("**/play.html?saveId=*")
        self._wait_player_ready(page)

        # Simulate network failure on PUT /api/saves/*/bundle
        def abort_bundle(route):
            if route.request.method == "PUT":
                route.abort()
            else:
                route.continue_()

        page.route("**/api/saves/*/bundle", abort_bundle)
        settings_dlg = self._open_player_settings(page)
        settings_dlg.get_by_role("button", name="保存进度").click()
        settings_dlg.wait_for(state="detached", timeout=5000)
        self._confirm_pvz_modal(page, "确认保存")
        page.locator(".player-toast", has_text="网络异常").wait_for(timeout=10000)
        self.assertIn("存在未上传修改", page.locator(".player-toolbar").inner_text())

        # Verify IndexedDB pvz-hub-offline-v1 stores entry under [userId, saveId]
        stored = page.evaluate(
            """async ([uid, sid]) => {
                return await new Promise((resolve, reject) => {
                    const req = indexedDB.open('pvz-hub-offline-v1', 1);
                    req.onsuccess = () => {
                        const db = req.result;
                        const tx = db.transaction('pendingSaves', 'readonly');
                        const g = tx.objectStore('pendingSaves').get([uid, sid]);
                        g.onsuccess = () => { db.close(); resolve(g.result || null); };
                        g.onerror = () => { db.close(); reject(g.error); };
                    };
                    req.onerror = () => reject(req.error);
                });
            }""",
            [user["id"], save_obj["id"]],
        )
        self.assertIsNotNone(stored)
        self.assertEqual(stored["userId"], user["id"])
        self.assertEqual(stored["saveId"], save_obj["id"])

        # Restore network and retry sync via Settings Hub
        page.unroute("**/api/saves/*/bundle")
        settings_dlg = self._open_player_settings(page)
        settings_dlg.get_by_role("button", name="重试上传").click()
        settings_dlg.wait_for(state="detached", timeout=5000)
        page.locator(".player-badge, .pvz-badge", has_text="云端已保存").wait_for(timeout=10000)

        # Concurrent edit from another session -> change mCoins in cloud & bump revision
        cloud_bundle = ctx.request.get(f"{self.base_url}/api/saves/{save_obj['id']}/bundle").json()
        u1_remote = bytearray(base64.b64decode(cloud_bundle["files"]["user1.dat"]))
        struct.pack_into("<i", u1_remote, 0x0008, 777)  # different coins -> different hash & rev 2
        cloud_bundle["files"]["user1.dat"] = base64.b64encode(bytes(u1_remote)).decode("ascii")
        put_remote = ctx.request.put(
            f"{self.base_url}/api/saves/{save_obj['id']}/bundle",
            data=json.dumps({
                "expectedRevision": cloud_bundle["save"]["revision"],
                "forceOverwrite": True,
                "files": cloud_bundle["files"],
            }),
            headers={"Content-Type": "application/json"},
        )
        self.assertEqual(put_remote.status, 200)

        # Local player still has revision=1 and mCoins=0 in C++ PlayerInfo -> Settings Hub -> Save -> Confirm -> 409 Conflict!
        settings_dlg = self._open_player_settings(page)
        settings_dlg.get_by_role("button", name="保存进度").click()
        settings_dlg.wait_for(state="detached", timeout=5000)
        self._confirm_pvz_modal(page, "确认保存")
        conflict_dlg = page.get_by_role("dialog").filter(has_text="检测到云端存档冲突")
        conflict_dlg.wait_for(timeout=10000)
        self.assertIn("检测到云端存档冲突", conflict_dlg.inner_text())

        # Click Keep Both -> creates sibling save "... (冲突副本 ...)" preserving originType
        conflict_dlg.get_by_role("button", name="保留双方").click()
        page.wait_for_timeout(1200)

        saves_now = ctx.request.get(f"{self.base_url}/api/saves").json()["saves"]
        self.assertEqual(len(saves_now), 2)
        copy_save = next(s for s in saves_now if "冲突副本" in s["name"])
        self.assertTrue(copy_save["name"].startswith("冲突测试档 (冲突副本 "))
        self.assertEqual(copy_save["originType"], "from_zero")

        # Note: abort_bundle causes one expected failed network request in console? Check if clean or ignore net::ERR_FAILED
        self.assertEqual(col["page_errors"], [])
        self.assertEqual(col["failed_imgs"], [])
        self.assertEqual(col["bad_responses"], [])

    # ------------------------------------------------------------------
    # Test 7a — Mobile Touch Viewport Smoke (Portrait & Landscape)
    # ------------------------------------------------------------------
    def test_07a_mobile_viewport_smoke(self) -> None:
        ctx = self._new_context(width=390, height=844, has_touch=True)
        page = ctx.new_page()
        col = self._attach_collectors(page)

        page.goto(f"{self.base_url}/", wait_until="networkidle")
        self._register_user_ui(page, "mobile_u1", "手机玩家", "pass1234")
        self._create_save_ui(page, "Mobile测试档", "full_unlock")

        page.locator(".save-card", has_text="Mobile测试档").get_by_role("button", name="加载游戏").click()
        page.wait_for_url("**/play.html?saveId=*")

        # Portrait 390x844 shows landscape suggestion banner with 如何全屏 left of 知道了 -> MobileFullscreenModal
        banner = page.locator(".portrait-banner")
        self._assert_portrait_fullscreen_guide(page)

        self._wait_player_ready(page, timeout_sec=75.0)

        # Landscape 844x390 hides landscape suggestion banner
        page.set_viewport_size({"width": 844, "height": 390})
        page.wait_for_timeout(300)
        self.assertEqual(banner.count(), 0)

        # Touch mobile context: minimalist icon-only toolbar, collapse/expand, and zero .cancel-held-fab
        toolbar = page.locator(".player-toolbar")
        toolbar.wait_for(state="visible", timeout=5000)
        self._assert_player_toolbar_palette(page, is_guest=False)
        self.assertEqual(page.locator(".cancel-held-fab").count(), 0)
        toolbar.get_by_role("button", name="收起").click()
        toolbar.wait_for(state="hidden", timeout=5000)
        expand_fab = page.locator(".toolbar-expand-fab")
        expand_fab.wait_for(state="visible", timeout=5000)
        self.assertEqual(expand_fab.inner_text().strip(), "")
        self.assertEqual(expand_fab.get_attribute("aria-label"), "工具栏")
        self.assertEqual(page.locator(".cancel-held-fab").count(), 0)

        expand_fab.click()
        toolbar.wait_for(state="visible", timeout=5000)

        self._assert_clean_collectors(col)

    # ------------------------------------------------------------------
    # Test 7b — WebKit (Safari engine) Mobile Viewport Smoke
    # ------------------------------------------------------------------
    def test_07b_webkit_mobile_viewport_smoke(self) -> None:
        if os.environ.get("PVZ_RUN_WEBKIT", "").strip().lower() not in ("1", "true", "yes"):
            self.skipTest("WebKit probe skipped by default (set PVZ_RUN_WEBKIT=1 to enable).")

        probe_code = (
            "from playwright.sync_api import sync_playwright\n"
            "with sync_playwright() as pw:\n"
            "    b = pw.webkit.launch(headless=True)\n"
            "    c = b.new_context()\n"
            "    p = c.new_page()\n"
            "    p.goto('data:text/html,ok')\n"
            "    b.close()\n"
        )
        try:
            probe = subprocess.run(
                [sys.executable, "-c", probe_code],
                timeout=12,
                capture_output=True,
                text=True,
            )
            if probe.returncode != 0:
                self.skipTest(f"Playwright WebKit unavailable in this environment: {probe.stderr.strip()}")
        except subprocess.TimeoutExpired:
            self.skipTest(
                "Playwright WebKit probe timed out in this environment; skipping WebKit smoke test."
            )

        wk_browser = self.pw.webkit.launch(headless=True)
        self.addCleanup(wk_browser.close)

        ctx = wk_browser.new_context(
            viewport={"width": 390, "height": 844},
            has_touch=True,
        )
        self.addCleanup(ctx.close)
        page = ctx.new_page()
        col = self._attach_collectors(page)

        page.goto(f"{self.base_url}/", wait_until="networkidle")
        self._register_user_ui(page, "webkit_u1", "Safari玩家", "pass1234")
        self._create_save_ui(page, "WebKit测试档", "full_unlock")

        page.locator(".save-card", has_text="WebKit测试档").get_by_role("button", name="加载游戏").click()
        page.wait_for_url("**/play.html?saveId=*")

        banner = page.locator(".portrait-banner")
        self._assert_portrait_fullscreen_guide(page)

        self._wait_player_ready(page, timeout_sec=75.0)

        page.set_viewport_size({"width": 844, "height": 390})
        page.wait_for_timeout(300)
        self.assertEqual(banner.count(), 0)

        self._assert_clean_collectors(col)


if __name__ == "__main__":
    unittest.main(verbosity=2)
