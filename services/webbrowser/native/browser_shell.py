#!/usr/bin/env python3
from __future__ import annotations

import argparse
import os
import pathlib
import re
import json
import sys
import time
from urllib.parse import quote_plus
from browser_common import normalize_target, logical_zoom, validate_display_scale, validate_appearance, validate_saved, DEFAULT_PALETTE

from PyQt6.QtCore import QTimer, QUrl, Qt, pyqtSignal, QSize, QRectF, QObject
from PyQt6.QtGui import QColor, QCloseEvent, QKeySequence, QShortcut, QIcon, QPixmap, QPainter, QPen, QPainterPath, QAction
from PyQt6.QtNetwork import QLocalServer, QLocalSocket
from PyQt6.QtWebEngineCore import QWebEngineDownloadRequest, QWebEnginePage, QWebEngineProfile, QWebEngineSettings, QWebEngineScript
from PyQt6.QtWebEngineWidgets import QWebEngineView
from PyQt6.QtWidgets import (
    QApplication,
    QHBoxLayout,
    QLineEdit,
    QMainWindow,
    QMessageBox,
    QProgressBar,
    QStackedWidget,
    QTabBar,
    QToolButton,
    QVBoxLayout,
    QWidget,
)

APP_ID = "bothy-native-webbrowser-v3"
SOCKET_NAME = "bothy-native-webbrowser-" + str(getattr(os,'getuid',lambda:0)())
PROFILE_DIR = pathlib.Path.home()/'.config/bothy-native-webbrowser'
CACHE_DIR = pathlib.Path.home()/'.cache/bothy-native-webbrowser'
DOWNLOAD_DIR = pathlib.Path.home()/'Downloads'
BOTHY_ORIGIN = os.environ.get('BOTHY_WEB_ORIGIN', 'http://127.0.0.1').rstrip('/')
HEADER_URL = QUrl(BOTHY_ORIGIN + "/webbrowser/header.html?v=cabin-20261110")
DEFAULT_HEADER_HEIGHT = 64
# Home and every new tab: Bothy's own Browser start page (search, saved websites, offline apps).
HOME_URL = QUrl(BOTHY_ORIGIN + "/webbrowser/?in=window")
LOCAL_HOSTS = {"127.0.0.1", "localhost"}
MAX_TABS = 6
# Where the kiosk goes when a Bothy page is chosen in the window (the launcher hands it to the kiosk's Browser page).
RETURN_FILE = CACHE_DIR / 'return.json'


def bothy_page(url: QUrl) -> str | None:
    """The path of a Bothy page other than the Browser, or None. Those belong in the kiosk, not in a browser tab."""
    if url.scheme() not in ('http', 'https') or url.host() not in LOCAL_HOSTS:
        return None
    path = url.path() or '/'
    if path.startswith('/webbrowser'):
        return None
    return path + ('?' + url.query() if url.query() else '') + ('#' + url.fragment() if url.fragment() else '')

WORDS = {
    'en': dict(back='Back', forward='Forward', reload='Reload', stop='Stop loading', home='Start page', new_tab='New tab',
               close='Close the browser', close_tab='Close tab', address='Search or enter a website address',
               tabs_full='Six tabs are open. Close a tab before opening another.', tabs='Tabs', start='Start page',
               failed='The Bothy header could not load. Reload the Bothy page and try again.'),
    'de': dict(back='Zurück', forward='Vorwärts', reload='Neu laden', stop='Laden stoppen', home='Startseite', new_tab='Neuer Tab',
               close='Browser schließen', close_tab='Tab schließen', address='Suchen oder Webadresse eingeben',
               tabs_full='Sechs Tabs sind offen. Schließe einen Tab, bevor du einen neuen öffnest.', tabs='Tabs', start='Startseite',
               failed='Die Bothy-Kopfzeile konnte nicht laden. Lade die Bothy-Seite neu und versuche es noch einmal.'),
}


def display_scale():
    try:
        value=float(os.environ.get('BOTHY_KIOSK_SCALE','1'))
        return validate_display_scale(value)
    except ValueError:
        return 1.0


DISPLAY_SCALE=display_scale()


def launch_appearance():
    try:
        return validate_appearance(json.loads(os.environ.get('BOTHY_BROWSER_APPEARANCE', 'null')))
    except (ValueError, TypeError):
        return None


def launch_saved():
    try:
        return validate_saved(json.loads(os.environ.get('BOTHY_BROWSER_SAVED', 'null')))
    except (ValueError, TypeError):
        return None


def appearance_script(appearance):
    return """(() => {
      if (location.origin !== ORIGIN) return;
      const appearance = APPEARANCE;
      if (!appearance) return;
      try {
        if (appearance.look) localStorage.setItem('bothy.look.v1', JSON.stringify(appearance.look));
        else localStorage.setItem('bothy.appearance.v1', JSON.stringify(appearance.settings));
        localStorage.setItem('bothy.lang', appearance.language);
      } catch (_) {}
      function apply() {
        if (appearance.look && window.BothyLook) window.BothyLook.save(appearance.look);
        else if (!window.BothyLook && window.bothyAppearance) window.bothyAppearance.save(appearance.settings);
        // The Pi's older WebEngine does not support CSS color-mix. Carry the
        // resolved surface color from Chromium instead of losing active states.
        if (!window.BothyLook && !CSS.supports('color', 'color-mix(in srgb, black, white)')) {
          const root = document.documentElement;
          if (appearance.palette.soft) root.style.setProperty('--case-soft', appearance.palette.soft, 'important');
          if (window.__cdBrowserSoftListener) window.removeEventListener('bothyAppearanceChanged', window.__cdBrowserSoftListener);
          window.__cdBrowserSoftListener = () => {
            const styles = getComputedStyle(root);
            const accent = styles.getPropertyValue('--case-accent').trim();
            const panel = styles.getPropertyValue('--case-panel').trim();
            if (!/^#[0-9a-f]{6}$/i.test(accent) || !/^#[0-9a-f]{6}$/i.test(panel)) return;
            const mixed = [1,3,5].map(i => Math.round(parseInt(accent.slice(i,i+2),16)*.12 + parseInt(panel.slice(i,i+2),16)*.88).toString(16).padStart(2,'0')).join('');
            root.style.setProperty('--case-soft', '#'+mixed, 'important');
          };
          window.addEventListener('bothyAppearanceChanged', window.__cdBrowserSoftListener);
        }
        // The kiosk's language (Settings > Display > Language), stored above before this page's own scripts ran,
        // so the page normally starts in it. A page that started otherwise is loaded once more.
        if (appearance.language && document.documentElement.lang !== appearance.language) {
          const key = 'bothy.langReload:' + location.pathname;
          try { if (!sessionStorage.getItem(key)) { sessionStorage.setItem(key, '1'); location.reload(); } } catch (_) {}
        }
      }
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply, {once:true});
      else apply();
    })()""".replace('ORIGIN', json.dumps(BOTHY_ORIGIN)).replace('APPEARANCE', json.dumps(appearance))


def saved_script(saved):
    """The first time the window opens, the start page takes over the websites saved on the kiosk's Browser page."""
    return """(() => {
      if (location.origin !== ORIGIN) return;
      try { if (localStorage.getItem('bothy.browser.bookmarks.v4') === null) localStorage.setItem('bothy.browser.bookmarks.v4', JSON.stringify(SAVED)); } catch (_) {}
    })()""".replace('ORIGIN', json.dumps(BOTHY_ORIGIN)).replace('SAVED', json.dumps(saved))


LOCAL_HIDE_JS = r"""
(() => {
  if (location.origin !== ORIGIN) return;
  function hideInnerHeader() {
    const root = document.documentElement;
    if (!root) return false;
    const style = document.createElement('style');
    style.id = 'cd-native-browser-hide-inner-header';
    // Important rules in a layer take priority over Bothy's unlayered header styles.
    style.textContent = `
      @layer native-browser {
        #cf-header, .cf-header, header[data-cd-header-version] { display: none !important; }
        html, body { margin-top: 0 !important; padding-top: 0 !important; }
        :root { --cf-header-height: 0px !important; --cd-header-height: 0px !important; --header-height: 0px !important; }
      }
    `;
    root.appendChild(style);
    root.dataset.cdNativeBrowserShell = '1';
    return true;
  }
  if (!hideInnerHeader()) {
    const observer = new MutationObserver(() => { if (hideInnerHeader()) observer.disconnect(); });
    observer.observe(document, { childList: true });
  }
})();
"""


def normalize_url(text: str) -> QUrl:
    try:
        return QUrl(normalize_target(text))
    except ValueError:
        return QUrl('https://duckduckgo.com/?q='+quote_plus(text))


def is_start_page(url: QUrl) -> bool:
    return url.host() in LOCAL_HOSTS and url.path().rstrip('/') == '/webbrowser'


def mix(a: str, b: str, amount: float) -> str:
    """a blended towards b by amount (0..1), as #rrggbb."""
    ca, cb = QColor(a), QColor(b)
    channel = lambda x, y: round(x + (y - x) * amount)
    return '#%02x%02x%02x' % (channel(ca.red(), cb.red()), channel(ca.green(), cb.green()), channel(ca.blue(), cb.blue()))


# Line icons on a 24-unit grid (1.8 stroke, round caps), the same family as Bothy's own icons.
ICONS = {
    'back': [[(15, 5), (8, 12), (15, 19)]],
    'forward': [[(9, 5), (16, 12), (9, 19)]],
    'reload': [[(20, 4), (20, 9), (15, 9)]],
    'stop': [[(6, 6), (18, 18)], [(18, 6), (6, 18)]],
    'home': [[(4, 11), (12, 4), (20, 11)], [(6.5, 9.5), (6.5, 20), (17.5, 20), (17.5, 9.5)], [(10, 20), (10, 14.5), (14, 14.5), (14, 20)]],
    'plus': [[(12, 5), (12, 19)], [(5, 12), (19, 12)]],
    'close': [[(6, 6), (18, 18)], [(18, 6), (6, 18)]],
    'tab-close': [[(8, 8), (16, 16)], [(16, 8), (8, 16)]],
    'lock': [[(8, 11), (8, 8), (9, 5.8), (12, 4.8), (15, 5.8), (16, 8), (16, 11)]],
    'search': [[(15.5, 15.5), (20, 20)]],
    'globe': [[(3.5, 12), (20.5, 12)]],
}


def paint_icon(name: str, color: str, size: int) -> QPixmap:
    pixmap = QPixmap(size, size)
    pixmap.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing)
    painter.scale(size / 24, size / 24)
    pen = QPen(QColor(color))
    pen.setWidthF(1.8)
    pen.setCapStyle(Qt.PenCapStyle.RoundCap)
    pen.setJoinStyle(Qt.PenJoinStyle.RoundJoin)
    painter.setPen(pen)
    for points in ICONS.get(name, []):
        path = QPainterPath()
        path.moveTo(*points[0])
        for point in points[1:]:
            path.lineTo(*point)
        painter.drawPath(path)
    if name == 'reload':
        painter.drawArc(QRectF(4, 4, 16, 16), 30 * 16, 290 * 16)
    elif name == 'lock':
        painter.drawRoundedRect(QRectF(5.5, 11, 13, 9), 2, 2)
    elif name == 'search':
        painter.drawEllipse(QRectF(4, 4, 12.5, 12.5))
    elif name == 'globe':
        painter.drawEllipse(QRectF(3.5, 3.5, 17, 17))
        painter.drawEllipse(QRectF(8.5, 3.5, 7, 17))
    painter.end()
    return pixmap


class AddressBar(QLineEdit):
    """Tapping into the address selects it all, so typing replaces it."""
    def mousePressEvent(self, event):  # type: ignore[override]
        if not self.hasFocus():
            self.setFocus(Qt.FocusReason.MouseFocusReason)
            self.selectAll()
            return
        super().mousePressEvent(event)

    def focusInEvent(self, event):  # type: ignore[override]
        super().focusInEvent(event)
        QTimer.singleShot(0, self.selectAll)


class TabArea(QObject):
    """A tab strip and the pages behind it, kept apart so the toolbar can sit between them (tabs on top,
    like every desktop browser). Mirrors the parts of QTabWidget the window uses."""
    currentChanged = pyqtSignal(int)
    tabCloseRequested = pyqtSignal(int)

    def __init__(self, parent: QWidget):
        super().__init__(parent)
        self.bar = QTabBar(parent)
        self.bar.setObjectName('browserTabs')
        self.bar.setDocumentMode(True)
        self.bar.setTabsClosable(True)
        self.bar.setMovable(True)
        self.bar.setExpanding(False)
        self.bar.setDrawBase(False)
        self.bar.setUsesScrollButtons(True)
        self.bar.setElideMode(Qt.TextElideMode.ElideRight)
        self.bar.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        self.stack = QStackedWidget(parent)
        self.bar.currentChanged.connect(self._current)
        self.bar.tabMoved.connect(self._moved)
        self.bar.tabCloseRequested.connect(self.tabCloseRequested)

    def _current(self, index: int) -> None:
        if 0 <= index < self.stack.count():
            self.stack.setCurrentIndex(index)
        self.currentChanged.emit(index)

    def _moved(self, src: int, dst: int) -> None:
        widget = self.stack.widget(src)
        self.stack.removeWidget(widget)
        self.stack.insertWidget(dst, widget)
        self.stack.setCurrentIndex(self.bar.currentIndex())

    def count(self) -> int: return self.stack.count()
    def widget(self, index: int): return self.stack.widget(index)
    def indexOf(self, widget) -> int: return self.stack.indexOf(widget)
    def currentIndex(self) -> int: return self.bar.currentIndex()
    def currentWidget(self): return self.stack.currentWidget()
    def setCurrentIndex(self, index: int) -> None: self.bar.setCurrentIndex(index)
    def setTabText(self, index: int, text: str) -> None: self.bar.setTabText(index, text)
    def setTabIcon(self, index: int, icon: QIcon) -> None: self.bar.setTabIcon(index, icon)
    def setTabToolTip(self, index: int, text: str) -> None: self.bar.setTabToolTip(index, text)

    def addTab(self, widget, title: str) -> int:
        self.stack.addWidget(widget)
        return self.bar.addTab(title)

    def removeTab(self, index: int) -> None:
        widget = self.stack.widget(index)
        self.stack.removeWidget(widget)
        self.bar.removeTab(index)


class BrowserPage(QWebEnginePage):
    new_tab_requested = pyqtSignal(QUrl)

    def acceptNavigationRequest(self, url: QUrl, nav_type, is_main_frame: bool) -> bool:  # type: ignore[override]
        # A Bothy page (Home, Maps, Library…) opened from a tab leaves the browser: the kiosk shows it instead.
        if is_main_frame and bothy_page(url) is not None:
            window = self.parent().window() if self.parent() else None
            if hasattr(window, 'leave_to'):
                window.leave_to(url)
                return False
        return super().acceptNavigationRequest(url, nav_type, is_main_frame)

    def createWindow(self, _window_type):  # type: ignore[override]
        window=self.parent().window()
        if hasattr(window,'add_tab'):
            view=window.add_tab(QUrl('about:blank'),switch=True)
            return view.page() if view is not None else None
        return None


class HeaderPage(QWebEnginePage):
    navigate_requested = pyqtSignal(QUrl)
    leave_requested = pyqtSignal(QUrl)

    def acceptNavigationRequest(self, url: QUrl, nav_type, is_main_frame: bool) -> bool:  # type: ignore[override]
        if not is_main_frame:
            return True
        if nav_type == QWebEnginePage.NavigationType.NavigationTypeLinkClicked:
            if url.host() in LOCAL_HOSTS or not url.host():
                path = url.path() or "/"
                if path.startswith("/webbrowser"):
                    self.navigate_requested.emit(HOME_URL)
                else:  # any other app: out of the browser, back to the kiosk on that page
                    self.leave_requested.emit(QUrl("http://127.0.0.1" + path + ("?" + url.query() if url.query() else "")))
                return False
        return url == HEADER_URL or url.path().endswith("/webbrowser/header.html")


class BrowserView(QWebEngineView):
    title_for_tab = pyqtSignal(str)

    def __init__(self, profile: QWebEngineProfile, parent=None, saved=None):
        super().__init__(parent)
        page = BrowserPage(profile, self)
        page.new_tab_requested.connect(self._open_new_tab)
        self.setPage(page)
        self.setZoomFactor(getattr(self.window(), 'ui_scale', logical_zoom(DISPLAY_SCALE, self.devicePixelRatioF())))
        self.titleChanged.connect(self._title_changed)
        self.loading = False
        self.loadStarted.connect(lambda: setattr(self, 'loading', True))
        self.loadFinished.connect(lambda _ok: setattr(self, 'loading', False))
        for name, source in (('bothy-browser-hide-inner-header', LOCAL_HIDE_JS.replace('ORIGIN', json.dumps(BOTHY_ORIGIN))),
                             ('bothy-browser-saved', saved_script(saved) if saved is not None else '')):
            if not source:
                continue
            script = QWebEngineScript()
            script.setName(name)
            script.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentCreation)
            script.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
            script.setSourceCode(source)
            page.scripts().insert(script)

    def _open_new_tab(self, url: QUrl) -> None:
        window = self.window()
        if hasattr(window, "add_tab"):
            window.add_tab(url, switch=True)

    def _title_changed(self, title: str) -> None:
        self.title_for_tab.emit(title or self.url().host() or "")


class MainWindow(QMainWindow):
    def __init__(self, start_url: QUrl, profile: QWebEngineProfile, auto_present=True):
        super().__init__()
        self.display_scale = DISPLAY_SCALE
        self.ui_scale = logical_zoom(self.display_scale, self.devicePixelRatioF())
        self.appearance = launch_appearance()
        self.saved = launch_saved()
        self.palette = dict(DEFAULT_PALETTE, **(self.appearance or {}).get('palette', {}))
        self.auto_present = auto_present
        self.presented = False
        self.header_load_ok = False
        self.pending_url = start_url
        self.profile = profile
        self.header_height = DEFAULT_HEADER_HEIGHT
        self.header_menu_open=False
        self.header_request_pending=False
        self.closing=False
        self.icon_dir = CACHE_DIR / 'icons'
        self.icon_dir.mkdir(parents=True, exist_ok=True)
        self.setWindowTitle("Bothy Web Browser")
        self.setWindowFlags(Qt.WindowType.FramelessWindowHint)
        self.setAttribute(Qt.WidgetAttribute.WA_DeleteOnClose, True)
        self.resize(self.screen().size())

        # WebEngine surfaces must not overlap. A full-window header can cover
        # both the page and native controls on the Pi's Wayland desktop.
        root = QWidget(self)
        root.setObjectName("nativeBrowserRoot")
        self.setCentralWidget(root)
        root_layout=QVBoxLayout(root)
        root_layout.setContentsMargins(0,0,0,0)
        root_layout.setSpacing(0)

        self.content = QWidget(root)
        self.content.setObjectName('browserContent')
        content_layout = QVBoxLayout(self.content)
        content_layout.setContentsMargins(0, 0, 0, 0)
        content_layout.setSpacing(0)

        # Tab strip: the tabs, then "+" right after the last one, then the close button at the far end.
        self.tabs = TabArea(self.content)
        self.tabs.currentChanged.connect(self.current_tab_changed)
        self.tabs.tabCloseRequested.connect(self.close_tab)
        strip = QWidget(self.content)
        strip.setObjectName('browserStrip')
        self.strip_layout = QHBoxLayout(strip)
        self.new_tab_btn = self._button('new_tab', 'stripButton')
        self.close_btn = self._button('close', 'stripButton')
        self.strip_layout.addWidget(self.tabs.bar, 0, Qt.AlignmentFlag.AlignBottom)
        self.strip_layout.addWidget(self.new_tab_btn, 0, Qt.AlignmentFlag.AlignVCenter)
        self.strip_layout.addStretch(1)
        self.strip_layout.addWidget(self.close_btn, 0, Qt.AlignmentFlag.AlignVCenter)
        content_layout.addWidget(strip)

        # Toolbar: back, forward, reload, start page, then the address field.
        toolbar = QWidget(self.content)
        toolbar.setObjectName("browserToolbar")
        self.toolbar_layout = QHBoxLayout(toolbar)
        self.back_btn = self._button('back')
        self.forward_btn = self._button('forward')
        self.reload_btn = self._button('reload')
        self.home_btn = self._button('home')
        self.address = AddressBar(toolbar)
        self.address.setObjectName('browserAddress')
        self.address.returnPressed.connect(self.navigate_from_bar)
        self.address_icon = QAction(self.address)
        self.address.addAction(self.address_icon, QLineEdit.ActionPosition.LeadingPosition)
        for button in (self.back_btn, self.forward_btn, self.reload_btn, self.home_btn):
            self.toolbar_layout.addWidget(button)
        self.toolbar_layout.addWidget(self.address, 1)
        content_layout.addWidget(toolbar)

        # A thin load line under the toolbar while a page loads.
        self.progress = QProgressBar(self.content)
        self.progress.setObjectName('browserProgress')
        self.progress.setTextVisible(False)
        self.progress.setRange(0, 100)
        self.progress.setValue(0)
        progress_box = QWidget(self.content)
        progress_box.setObjectName('browserProgressBox')
        progress_layout = QVBoxLayout(progress_box)
        progress_layout.setContentsMargins(0, 0, 0, 0)
        progress_layout.addWidget(self.progress)
        self.progress_box = progress_box
        content_layout.addWidget(progress_box)
        content_layout.addWidget(self.tabs.stack, 1)

        self.header = QWebEngineView(root)
        self.header.setObjectName("bothyExactHeader")
        self.header.setFixedHeight(round(DEFAULT_HEADER_HEIGHT*self.ui_scale))
        header_page = HeaderPage(profile, self.header)
        header_page.setBackgroundColor(QColor(self.palette['header']))
        header_page.navigate_requested.connect(self.open_in_current_tab)
        header_page.leave_requested.connect(self.leave_to)
        self.header.setPage(header_page)
        self._install_appearance_script()
        self.header.setZoomFactor(self.ui_scale)
        self.header.setContextMenuPolicy(Qt.ContextMenuPolicy.NoContextMenu)
        self.header.loadFinished.connect(self._header_loaded)
        self.header.load(HEADER_URL)
        # Prepare the local header while the kiosk remains on screen.
        header_page.setVisible(True)
        root_layout.addWidget(self.header)
        root_layout.addWidget(self.content,1)

        self.header_state_timer = QTimer(self)
        self.header_state_timer.setInterval(250)
        self.header_state_timer.timeout.connect(self._sync_header_state)
        self.header_state_timer.start()

        self.back_btn.clicked.connect(lambda: self.current_view().back())
        self.forward_btn.clicked.connect(lambda: self.current_view().forward())
        self.reload_btn.clicked.connect(self.reload_or_stop)
        self.home_btn.clicked.connect(lambda: self.open_in_current_tab(HOME_URL))
        self.new_tab_btn.clicked.connect(lambda: self.add_tab(HOME_URL, switch=True))
        self.close_btn.clicked.connect(self.close)

        self._shortcut("Ctrl+L", self.address.setFocus)
        self._shortcut("Ctrl+T", lambda: self.add_tab(HOME_URL, switch=True))
        self._shortcut("Ctrl+W", lambda: self.close_tab(self.tabs.currentIndex()))
        self._shortcut("Alt+Left", lambda: self.current_view().back())
        self._shortcut("Alt+Right", lambda: self.current_view().forward())
        self._shortcut("Alt+Home", lambda: self.open_in_current_tab(HOME_URL))
        self._shortcut("F5", lambda: self.current_view().reload())
        # Escape is also the deck's Back button: one page back, and out of the browser from the first page.
        self._shortcut("Escape", self.escape)

        self._sync_display_scale(force=True)

        self.startup_timer = QTimer(self)
        self.startup_timer.setSingleShot(True)
        self.startup_timer.timeout.connect(self._startup_failed)
        self.startup_timer.start(20000)
        # A shown offscreen surface lets WebEngine paint at the final viewport
        # size without covering the kiosk with an uninitialised window.
        self.setAttribute(Qt.WidgetAttribute.WA_DontShowOnScreen, True)
        self.showFullScreen()

    # Words follow the interface language the Bothy page passed along.
    def word(self, key: str) -> str:
        language = (self.appearance or {}).get('language', 'en')
        return WORDS.get(language, WORDS['en']).get(key, WORDS['en'][key])

    def _install_appearance_script(self):
        scripts = self.header.page().scripts()
        for previous in scripts.find('bothy-browser-appearance'):
            scripts.remove(previous)
        script = QWebEngineScript()
        script.setName('bothy-browser-appearance')
        script.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentCreation)
        script.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
        script.setRunsOnSubFrames(False)
        script.setSourceCode(appearance_script(self.appearance))
        scripts.insert(script)

    def apply_appearance(self, appearance):
        if appearance is None:
            return
        self.appearance = validate_appearance(appearance)
        self.palette = dict(DEFAULT_PALETTE, **self.appearance['palette'])
        self._install_appearance_script()
        self.header.page().setBackgroundColor(QColor(self.palette['header']))
        self.header.page().runJavaScript(appearance_script(self.appearance))
        self._sync_display_scale(force=True)

    def _startup_failed(self):
        if self.presented or self.closing:
            return
        QMessageBox.warning(None, 'Web Browser', self.word('failed'))
        self.close()

    def _present_ready(self):
        if self.presented or self.closing:
            return
        self.presented = True
        self.startup_timer.stop()
        self.hide()
        self.setAttribute(Qt.WidgetAttribute.WA_DontShowOnScreen, False)
        if self.auto_present:
            self.showFullScreen()
        # Start the internet renderer after the local header, reducing startup
        # contention on the Pi. A slow website cannot delay the shared header.
        self.add_tab(self.pending_url, switch=True)

    def _stylesheet(self, scale: float) -> str:
        p = self.palette
        settings = (self.appearance or {}).get('settings', {})
        look = (self.appearance or {}).get('look') or {}
        corners = look.get('corners') or {'tactical': 'square', 'compact': 'small'}.get(settings.get('corners'), 'rounded')
        r = {'square': 3, 'small': 6}.get(corners, 10)
        compact = (look.get('density') or settings.get('density')) == 'compact'
        bar = 42 if compact else 46          # toolbar controls
        tab = 36 if compact else 40          # tab height
        colors = dict(
            bg=p['bg'], panel=p['panel'], line=p['line'], text=p['text'], muted=p['muted'], accent=p['accent'],
            strip=p['header'],
            hover=mix(p['panel'], p['text'], .09), press=mix(p['panel'], p['text'], .15),
            tab_hover=mix(p['header'], p['text'], .06), field=mix(p['bg'], p['panel'], .35),
            field_focus=p['bg'], select=mix(p['panel'], p['accent'], .45),
        )
        px = lambda v: f"{max(1, round(v * scale))}px"
        close_icon = (self.icon_dir / 'tab-close.png').as_posix()
        close_hover = (self.icon_dir / 'tab-close-hover.png').as_posix()
        return f"""
          QMainWindow, QWidget#nativeBrowserRoot, QWidget#browserContent {{ background:{colors['bg']}; color:{colors['text']}; font-family:sans-serif; }}
          QWidget#browserStrip {{ background:{colors['strip']}; }}
          QTabBar#browserTabs {{ background:transparent; }}
          QTabBar#browserTabs::tab {{
            background:transparent; color:{colors['muted']}; border:0; margin:0 {px(2)} 0 0;
            padding:0 {px(8)} 0 {px(12)}; height:{px(tab)}; min-width:{px(132)}; max-width:{px(240)};
            border-top-left-radius:{px(r)}; border-top-right-radius:{px(r)}; font-size:{px(13)};
          }}
          QTabBar#browserTabs::tab:hover {{ background:{colors['tab_hover']}; color:{colors['text']}; }}
          QTabBar#browserTabs::tab:selected {{ background:{colors['panel']}; color:{colors['text']}; }}
          QTabBar#browserTabs::close-button {{ image:url("{close_icon}"); subcontrol-position:right; margin:0 {px(2)}; padding:{px(3)}; border-radius:{px(max(3, r - 2))}; width:{px(14)}; height:{px(14)}; }}
          QTabBar#browserTabs::close-button:hover {{ image:url("{close_hover}"); background:{colors['press']}; }}
          QTabBar#browserTabs QToolButton {{ background:{colors['strip']}; border:0; color:{colors['muted']}; width:{px(24)}; }}
          QToolButton#stripButton {{ min-width:{px(36)}; max-width:{px(36)}; min-height:{px(32)}; max-height:{px(32)}; border:0; border-radius:{px(max(4, r - 2))}; background:transparent; margin-top:{px(4)}; }}
          QToolButton#stripButton:hover {{ background:{colors['tab_hover']}; }}
          QToolButton#stripButton:pressed {{ background:{mix(p['header'], p['text'], .12)}; }}
          QWidget#browserToolbar {{ background:{colors['panel']}; }}
          QToolButton#toolbarButton {{ min-width:{px(bar - 4)}; max-width:{px(bar - 4)}; min-height:{px(bar - 4)}; max-height:{px(bar - 4)}; border:0; border-radius:{px(max(4, r))}; background:transparent; }}
          QToolButton#toolbarButton:hover {{ background:{colors['hover']}; }}
          QToolButton#toolbarButton:pressed {{ background:{colors['press']}; }}
          QLineEdit#browserAddress {{
            min-height:{px(bar - 6)}; max-height:{px(bar - 6)}; border:{px(1)} solid {colors['line']}; border-radius:{px((bar - 6) / 2 if r >= 10 else r)};
            background:{colors['field']}; color:{colors['text']}; padding:0 {px(14)} 0 {px(4)}; font-size:{px(15)};
            selection-background-color:{colors['select']}; selection-color:{colors['text']};
          }}
          QLineEdit#browserAddress:focus {{ border-color:{colors['accent']}; background:{colors['field_focus']}; }}
          QWidget#browserProgressBox {{ background:{colors['panel']}; border-bottom:{px(1)} solid {colors['line']}; }}
          QProgressBar#browserProgress {{ border:0; background:transparent; min-height:{px(2)}; max-height:{px(2)}; }}
          QProgressBar#browserProgress::chunk {{ background:{colors['accent']}; }}
          QToolTip {{ background:{colors['panel']}; color:{colors['text']}; border:{px(1)} solid {colors['line']}; padding:{px(4)} {px(8)}; }}
        """

    def _sync_display_scale(self, force=False) -> None:
        scale = logical_zoom(self.display_scale, self.devicePixelRatioF())
        if not force and abs(scale - self.ui_scale) < .001:
            return
        self.ui_scale = scale
        self.header.setZoomFactor(scale)
        for index in range(self.tabs.count()):
            self.tabs.widget(index).setZoomFactor(scale)
        self.address_shows = None
        self._refresh_icons()
        self.setStyleSheet(self._stylesheet(scale))
        self.toolbar_layout.setContentsMargins(*(round(value*scale) for value in (8, 5, 10, 5)))
        self.toolbar_layout.setSpacing(max(1, round(2*scale)))
        self.strip_layout.setContentsMargins(*(round(value*scale) for value in (8, 6, 8, 0)))
        self.strip_layout.setSpacing(max(1, round(4*scale)))
        self.tabs.bar.setIconSize(QSize(round(16*scale), round(16*scale)))
        if not self.header_menu_open:
            self.header.setFixedHeight(round(self.header_height*scale))

    def _header_loaded(self, ok: bool) -> None:
        self.header_load_ok = ok
        if ok:
            self.header.page().runJavaScript('''
              (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
                requestAnimationFrame(() => requestAnimationFrame(() => {window.__cdBrowserHeaderPaintReady = true;}));
              });
            ''')
            self._sync_header_state()

    def resizeEvent(self, event) -> None:  # type: ignore[override]
        super().resizeEvent(event)
        if hasattr(self,'header') and hasattr(self,'header_menu_open') and self.header_menu_open:
            self.header.setFixedHeight(max(1,self.centralWidget().height()))

    def _sync_header_state(self) -> None:
        if self.closing or self.header_request_pending:
            return
        self._sync_display_scale()
        script = r"""
        (() => {
          const header = document.querySelector('#cf-header,.cf-header');
          const headerRect = header ? header.getBoundingClientRect() : {height:64};
          let popovers = [];
          // Older Pi Qt builds do not recognise :popover-open.
          try { popovers = [...document.querySelectorAll('[popover]:popover-open')]; } catch (_) {}
          const nodes = [
            document.querySelector('.cd-mobile-nav-layer:not([hidden])'),
            document.querySelector('.cf-apps[open] .cf-apps-menu'),
            document.querySelector('#cd-ups-v3-panel[data-open="1"]'),
            ...document.querySelectorAll('.cf-popover[data-open="1"],[role="dialog"][data-open="1"]'),
            ...popovers
          ];
          // Test state rather than popup height: the closed header's viewport
          // is deliberately short, so a menu might initially be clipped.
          const menuOpen = nodes.some(el => el && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden');
          const ready = !!(header && window.__cdBrowserHeaderPaintReady && window.BothyLook
            && getComputedStyle(header).display === 'flex' && headerRect.height >= 48);
          const palette = {}, styles = getComputedStyle(document.documentElement);
          for (const name of ['bg','panel','raised','line','muted','text','accent','soft']) {
            let color = styles.getPropertyValue('--case-'+name).trim();
            if (/^#[0-9a-f]{3}$/i.test(color)) color = '#'+[...color.slice(1)].map(c=>c+c).join('');
            if (/^#[0-9a-f]{6}$/i.test(color)) palette[name] = color;
          }
          if (header) {
            const c = getComputedStyle(header).backgroundColor.match(/\d+/g);
            if (c && c.length >= 3) palette.header = '#' + c.slice(0, 3).map(n => (+n).toString(16).padStart(2, '0')).join('');
          }
          return {height:headerRect.height || 64, menuOpen, ready,
            appearance: window.BothyLook ? {look:window.BothyLook.current(),settings:window.bothyAppearance?.get() || {},
              palette,language:document.documentElement.lang==='de'?'de':'en'} : null};
        })()
        """
        self.header_request_pending=True
        self.header.page().runJavaScript(script, self._queue_header_state)

    def _queue_header_state(self, state) -> None:
        self.header_request_pending=False
        if self.closing:
            return
        # Resizing a WebEngine view from inside its JavaScript callback can
        # re-enter the compositor. Apply geometry after that callback returns.
        QTimer.singleShot(0,lambda:self._apply_header_state(state))

    def _apply_header_state(self, state) -> None:
        if self.closing or not isinstance(state, dict):
            return
        if state.get('ready') and state.get('appearance'):
            try:
                appearance = validate_appearance(state['appearance'])
                palette = dict(self.palette, **appearance['palette'])
                appearance['palette'] = palette
                if appearance != self.appearance:
                    self.palette = palette
                    self.appearance = appearance
                    self._install_appearance_script()
                    self._sync_display_scale(force=True)
                    self.update_navigation()
            except (ValueError, TypeError):
                pass
        measured = state.get("height", DEFAULT_HEADER_HEIGHT)
        try:
            measured_height = max(1, float(measured))
        except (TypeError, ValueError):
            measured_height = DEFAULT_HEADER_HEIGHT
        self.header_height=measured_height
        self.header_menu_open=bool(state.get('menuOpen'))
        if self.header_menu_open:
            if self.content.isVisible():
                self.content.hide()
            target=max(1,self.centralWidget().height())
        else:
            target=round(measured_height*self.ui_scale)
        if self.header.height()!=target:
            self.header.setFixedHeight(target)
        if not self.header_menu_open and not self.content.isVisible():
            self.content.show()
        if self.header_load_ok and state.get('ready') and not self.presented:
            QTimer.singleShot(0, self._present_ready)

    def _shortcut(self, sequence: str, callback) -> QShortcut:
        shortcut = QShortcut(QKeySequence(sequence), self)
        shortcut.activated.connect(callback)
        return shortcut

    @staticmethod
    def _button(key: str, name: str = 'toolbarButton') -> QToolButton:
        button = QToolButton()
        button.setObjectName(name)
        button.setProperty('wordKey', key)
        button.setAutoRaise(True)
        button.setFocusPolicy(Qt.FocusPolicy.TabFocus)
        return button

    def _icon(self, name: str, size: int) -> QIcon:
        """An icon in the theme's text colour, faded when the button can't be used."""
        dpr = max(1.0, self.devicePixelRatioF())
        px = round(size * dpr * 1.5)
        icon = QIcon()
        for mode, color in ((QIcon.Mode.Normal, self.palette['text']), (QIcon.Mode.Active, self.palette['text']),
                            (QIcon.Mode.Disabled, mix(self.palette['panel'], self.palette['muted'], .45))):
            pixmap = paint_icon(name, color, px)
            pixmap.setDevicePixelRatio(px / size)
            icon.addPixmap(pixmap, mode)
        return icon

    def _refresh_icons(self):
        """Every icon, for a new scale or theme. Loading pages only swap reload/stop (_sync_reload)."""
        size = round(20 * self.ui_scale)
        names = {'back': 'back', 'forward': 'forward', 'reload': 'reload', 'home': 'home', 'new_tab': 'plus', 'close': 'close',
                 'stop': 'stop'}
        self.icons = {name: self._icon(name, size) for name in set(names.values())}
        for button in (self.back_btn, self.forward_btn, self.reload_btn, self.home_btn, self.new_tab_btn, self.close_btn):
            key = button.property('wordKey')
            button.setIcon(self.icons[names[key]])
            button.setIconSize(QSize(size, size) if button not in (self.new_tab_btn, self.close_btn) else QSize(round(18 * self.ui_scale), round(18 * self.ui_scale)))
            button.setToolTip(self.word(key))
            button.setAccessibleName(self.word(key))
        small = round(16 * self.ui_scale)
        self.address_icons = {name: self._icon(name, small) for name in ('search', 'lock', 'globe')}
        self.globe_icon = self._icon('globe', 16)
        # The tab close crosses as files, because Qt's stylesheet takes close-button images by path.
        for file, color in (('tab-close.png', self.palette['muted']), ('tab-close-hover.png', self.palette['text'])):
            paint_icon('tab-close', color, 48).save(str(self.icon_dir / file))
        self.address.setPlaceholderText(self.word('address'))
        self.reload_shows = None
        self._sync_reload()

    def _sync_reload(self) -> None:
        loading = self._current_loading()
        if loading != self.reload_shows:
            self.reload_shows = loading
            self.reload_btn.setIcon(self.icons['stop' if loading else 'reload'])
            self.reload_btn.setToolTip(self.word('stop' if loading else 'reload'))
            self.reload_btn.setAccessibleName(self.word('stop' if loading else 'reload'))
        self._address_icon()

    def _current_loading(self) -> bool:
        widget = self.tabs.currentWidget() if hasattr(self, 'tabs') else None
        return bool(isinstance(widget, BrowserView) and widget.loading)

    def _address_icon(self) -> None:
        widget = self.tabs.currentWidget()
        url = widget.url() if isinstance(widget, BrowserView) else QUrl()
        name = 'search' if not url.isValid() or url.isEmpty() or is_start_page(url) else 'lock' if url.scheme() == 'https' else 'globe'
        if getattr(self, 'address_shows', None) != name:
            self.address_shows = name
            self.address_icon.setIcon(self.address_icons[name])

    def add_tab(self, url: QUrl, switch: bool = True) -> BrowserView | None:
        # Limit renderer memory without replacing an existing page.
        if self.tabs.count()>=MAX_TABS:
            QMessageBox.information(self, self.word('tabs'), self.word('tabs_full'))
            return None
        view = BrowserView(self.profile, self.tabs.stack, self.saved)
        index = self.tabs.addTab(view, self.word('new_tab'))
        if not is_start_page(url):
            self.tabs.setTabIcon(index, self.globe_icon)  # until the website's own icon arrives
        view.urlChanged.connect(lambda u, v=view: self._url_changed(v, u))
        view.loadStarted.connect(lambda v=view: self._load_state(v))
        view.loadProgress.connect(lambda value, v=view: self._load_state(v, value))
        view.loadFinished.connect(lambda _ok, v=view: self._load_state(v))
        view.title_for_tab.connect(lambda title, v=view: self._title_changed(v, title))
        view.iconChanged.connect(lambda icon, v=view: self._tab_icon(v, icon))
        if switch:
            self.tabs.setCurrentIndex(index)
        view.load(url)
        self.update_navigation()
        return view

    def _tab_icon(self, view: BrowserView, icon: QIcon) -> None:
        index = self.tabs.indexOf(view)
        if index >= 0:
            start = is_start_page(view.url())
            self.tabs.setTabIcon(index, QIcon() if start else self.globe_icon if icon.isNull() else icon)

    def _load_state(self, view: BrowserView, value: int | None = None) -> None:
        if view is not self.tabs.currentWidget():
            return
        loading = view.loading
        self.progress.setValue(value if loading and value is not None else (8 if loading else 0))
        self.progress.setVisible(True)
        self.update_navigation()

    def _title_changed(self, view: BrowserView, title: str) -> None:
        index = self.tabs.indexOf(view)
        if index >= 0:
            clean = re.sub(r"\s+", " ", title).strip()
            if is_start_page(view.url()) or not clean:
                clean = self.word('start') if is_start_page(view.url()) else self.word('new_tab')
            self.tabs.setTabText(index, clean)
            self.tabs.setTabToolTip(index, clean)

    def _show_address(self, view: BrowserView) -> None:
        # The start page shows an empty field with the "Search or enter…" hint.
        url = view.url()
        self.address.setText('' if is_start_page(url) or url.toString() == 'about:blank' else url.toString())
        self.address.setCursorPosition(0)

    def _url_changed(self, view: BrowserView, url: QUrl) -> None:
        self._title_changed(view, view.title())
        if view is self.current_view():
            if not self.address.hasFocus():
                self._show_address(view)
            self.update_navigation()

    def current_view(self) -> BrowserView:
        widget = self.tabs.currentWidget()
        if not isinstance(widget, BrowserView):
            raise RuntimeError("no current browser tab")
        return widget

    def current_tab_changed(self, _index: int) -> None:
        if self.tabs.count() == 0:
            return
        self._show_address(self.current_view())
        self.update_navigation()

    def update_navigation(self) -> None:
        if self.tabs.count():
            view = self.current_view()
            history = view.history()
            self.back_btn.setEnabled(history.canGoBack())
            self.forward_btn.setEnabled(history.canGoForward())
            self.home_btn.setEnabled(not is_start_page(view.url()))
            self.progress.setValue(self.progress.value() if view.loading else 0)
        self.new_tab_btn.setEnabled(self.tabs.count()<MAX_TABS)
        self._sync_reload()

    def reload_or_stop(self) -> None:
        view = self.current_view()
        view.stop() if view.loading else view.reload()

    def escape(self) -> None:
        if self.address.hasFocus():
            self._show_address(self.current_view())
            self.current_view().setFocus()
            return
        view = self.current_view() if self.tabs.count() else None
        if view is not None and view.history().canGoBack():
            view.back()
        else:
            self.close()

    def close_tab(self, index: int) -> None:
        if index < 0:
            return
        widget = self.tabs.widget(index)
        self.tabs.removeTab(index)
        if widget is not None:
            widget.deleteLater()
        if self.tabs.count() == 0:
            self.close()
        else:
            self.update_navigation()

    def navigate_from_bar(self) -> None:
        text = self.address.text().strip()
        self.open_in_current_tab(normalize_url(text) if text else HOME_URL)
        self.current_view().setFocus()

    def open_in_current_tab(self, url: QUrl) -> None:
        if not self.presented:
            self.pending_url = url
            return
        if self.tabs.count() == 0:
            self.add_tab(url, switch=True)
        else:
            self.current_view().load(url)

    def raise_window(self) -> None:
        if not self.presented:
            return
        self.showFullScreen()
        self.raise_()
        self.activateWindow()

    def leave_to(self, url: QUrl) -> None:
        """Close the browser and send the kiosk to a Bothy page: its Browser page picks the path up from the launcher."""
        path = bothy_page(url)
        if path is None or self.closing:
            return
        try:
            RETURN_FILE.write_text(json.dumps({'path': path, 'at': time.time()}), encoding='utf-8')
        except OSError:
            pass
        self.close()

    def closeEvent(self, event: QCloseEvent) -> None:
        self.closing=True
        self.header_state_timer.stop()
        self.startup_timer.stop()
        for index in range(self.tabs.count()):
            view = self.tabs.widget(index)
            if isinstance(view, QWebEngineView):
                view.stop()
        super().closeEvent(event)


def single_instance_or_signal(url: QUrl) -> tuple[bool, QLocalServer | None]:
    socket = QLocalSocket()
    socket.connectToServer(SOCKET_NAME)
    if socket.waitForConnected(150):
        socket.write((json.dumps({'url':url.toString(), 'display_scale':DISPLAY_SCALE, 'appearance':launch_appearance()}) + "\n").encode("utf-8"))
        socket.flush()
        socket.waitForBytesWritten(150)
        socket.disconnectFromServer()
        return False, None
    QLocalServer.removeServer(SOCKET_NAME)
    server = QLocalServer()
    server.setSocketOptions(QLocalServer.SocketOption.UserAccessOption)
    if not server.listen(SOCKET_NAME):
        raise RuntimeError('Could not create the browser socket: '+server.errorString())
    return True, server


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default=HOME_URL.toString())
    args = parser.parse_args()

    os.environ.setdefault("QTWEBENGINE_CHROMIUM_FLAGS", "--disable-dev-shm-usage")
    PROFILE_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)

    app = QApplication(sys.argv)
    app.setApplicationName(APP_ID)
    app.setOrganizationName("Bothy")
    app.setQuitOnLastWindowClosed(True)

    start_url = normalize_url(args.url)
    primary, server = single_instance_or_signal(start_url)
    if not primary:
        return 0

    profile = QWebEngineProfile("bothy-native-webbrowser", app)
    profile.setPersistentStoragePath(str(PROFILE_DIR))
    profile.setCachePath(str(CACHE_DIR))
    profile.setHttpCacheMaximumSize(32*1024*1024)
    profile.setPersistentCookiesPolicy(QWebEngineProfile.PersistentCookiesPolicy.ForcePersistentCookies)
    profile.settings().setAttribute(QWebEngineSettings.WebAttribute.FullScreenSupportEnabled, True)
    profile.settings().setAttribute(QWebEngineSettings.WebAttribute.JavascriptCanOpenWindows, True)

    def download_requested(item: QWebEngineDownloadRequest) -> None:
        filename = pathlib.Path(item.downloadFileName() or "download").name
        item.setDownloadDirectory(str(DOWNLOAD_DIR))
        item.setDownloadFileName(filename)
        item.accept()

    profile.downloadRequested.connect(download_requested)
    window = MainWindow(start_url, profile)

    assert server is not None
    def accept_connection() -> None:
        sock = server.nextPendingConnection()
        if sock is None:
            return
        if sock.waitForReadyRead(150):
            raw = bytes(sock.readAll()).decode("utf-8", "replace").strip()
            if raw:
                if raw.startswith('{'):
                    try:
                        message = json.loads(raw)
                        scale = validate_display_scale(message['display_scale'])
                        target = normalize_target(message['url'])
                        appearance = validate_appearance(message.get('appearance'))
                    except (ValueError, KeyError, TypeError):
                        sock.disconnectFromServer()
                        return
                    window.display_scale = scale
                    window._sync_display_scale()
                    window.apply_appearance(appearance)
                    raw = target
                url = normalize_url(raw)
                # Opening the Browser again only brings the window forward; a website opens in the current tab.
                if not is_start_page(url):
                    window.open_in_current_tab(url)
        window.raise_window()
        sock.disconnectFromServer()

    server.newConnection.connect(accept_connection)
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
