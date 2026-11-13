#!/usr/bin/env python3
from __future__ import annotations

import argparse
import os
import pathlib
import re
import json
import sys
from urllib.parse import quote_plus
from browser_common import normalize_target, logical_zoom, validate_display_scale, validate_appearance, DEFAULT_PALETTE

from PyQt6.QtCore import QTimer, QUrl, Qt, pyqtSignal, QSize, QRectF
from PyQt6.QtGui import QColor, QCloseEvent, QKeySequence, QShortcut, QIcon, QPixmap, QPainter, QPen, QPainterPath
from PyQt6.QtNetwork import QLocalServer, QLocalSocket
from PyQt6.QtWebEngineCore import QWebEngineDownloadRequest, QWebEnginePage, QWebEngineProfile, QWebEngineSettings, QWebEngineScript
from PyQt6.QtWebEngineWidgets import QWebEngineView
from PyQt6.QtWidgets import (
    QApplication,
    QHBoxLayout,
    QLineEdit,
    QMainWindow,
    QMessageBox,
    QTabWidget,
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
HOME_URL = QUrl("https://duckduckgo.com/")
LOCAL_HOSTS = {"127.0.0.1", "localhost"}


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
        if (document.documentElement.lang !== appearance.language) {
          const button = document.querySelector('[data-lang="' + appearance.language + '"]');
          if (button) button.click();
        }
      }
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply, {once:true});
      else apply();
    })()""".replace('ORIGIN', json.dumps(BOTHY_ORIGIN)).replace('APPEARANCE', json.dumps(appearance))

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


class BrowserPage(QWebEnginePage):
    new_tab_requested = pyqtSignal(QUrl)

    def createWindow(self, _window_type):  # type: ignore[override]
        window=self.parent().window()
        if hasattr(window,'add_tab'):
            view=window.add_tab(QUrl('about:blank'),switch=True)
            return view.page() if view is not None else None
        return None


class HeaderPage(QWebEnginePage):
    navigate_requested = pyqtSignal(QUrl)

    def acceptNavigationRequest(self, url: QUrl, nav_type, is_main_frame: bool) -> bool:  # type: ignore[override]
        if not is_main_frame:
            return True
        if nav_type == QWebEnginePage.NavigationType.NavigationTypeLinkClicked:
            if url.host() in LOCAL_HOSTS or not url.host():
                path = url.path() or "/"
                if path.startswith("/webbrowser"):
                    self.navigate_requested.emit(HOME_URL)
                else:
                    self.navigate_requested.emit(QUrl("http://127.0.0.1" + path + ("?" + url.query() if url.query() else "")))
                return False
        return url == HEADER_URL or url.path().endswith("/webbrowser/header.html")


class BrowserView(QWebEngineView):
    title_for_tab = pyqtSignal(str)

    def __init__(self, profile: QWebEngineProfile, parent=None):
        super().__init__(parent)
        page = BrowserPage(profile, self)
        page.new_tab_requested.connect(self._open_new_tab)
        self.setPage(page)
        self.setZoomFactor(getattr(self.window(), 'ui_scale', logical_zoom(DISPLAY_SCALE, self.devicePixelRatioF())))
        self.titleChanged.connect(self._title_changed)
        script = QWebEngineScript()
        script.setName('bothy-browser-hide-inner-header')
        script.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentCreation)
        script.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
        script.setSourceCode(LOCAL_HIDE_JS.replace('ORIGIN', json.dumps(BOTHY_ORIGIN)))
        page.scripts().insert(script)

    def _open_new_tab(self, url: QUrl) -> None:
        window = self.window()
        if hasattr(window, "add_tab"):
            window.add_tab(url, switch=True)

    def _title_changed(self, title: str) -> None:
        self.title_for_tab.emit(title or self.url().host() or "New tab")


class MainWindow(QMainWindow):
    def __init__(self, start_url: QUrl, profile: QWebEngineProfile, auto_present=True):
        super().__init__()
        self.display_scale = DISPLAY_SCALE
        self.ui_scale = logical_zoom(self.display_scale, self.devicePixelRatioF())
        self.appearance = launch_appearance()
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

        toolbar = QWidget(self.content)
        toolbar.setObjectName("browserToolbar")
        toolbar_layout = QHBoxLayout(toolbar)
        self.toolbar_layout = toolbar_layout
        toolbar_layout.setContentsMargins(8, 6, 8, 6)
        toolbar_layout.setSpacing(6)

        self.back_btn = self._button("←", "Back")
        self.forward_btn = self._button("→", "Forward")
        self.reload_btn = self._button("↻", "Reload")
        self.home_btn = self._button("⌂", "Home")
        self.new_tab_btn = self._button("+", "New tab")
        self.close_btn = self._button("×", "Close Web Browser")
        self.address = QLineEdit(toolbar)
        self.address.setPlaceholderText("Enter a URL or search term")
        self.address.setClearButtonEnabled(True)
        self.address.returnPressed.connect(self.navigate_from_bar)

        for button in (self.back_btn, self.forward_btn, self.reload_btn, self.home_btn, self.new_tab_btn):
            toolbar_layout.addWidget(button)
        toolbar_layout.addWidget(self.address, 1)
        toolbar_layout.addWidget(self.close_btn)
        content_layout.addWidget(toolbar)

        self.tabs = QTabWidget(self.content)
        self.tabs.setDocumentMode(True)
        self.tabs.setTabsClosable(True)
        self.tabs.setMovable(True)
        self.tabs.currentChanged.connect(self.current_tab_changed)
        self.tabs.tabCloseRequested.connect(self.close_tab)
        content_layout.addWidget(self.tabs, 1)

        self.header = QWebEngineView(root)
        self.header.setObjectName("bothyExactHeader")
        self.header.setFixedHeight(round(DEFAULT_HEADER_HEIGHT*self.ui_scale))
        header_page = HeaderPage(profile, self.header)
        header_page.setBackgroundColor(QColor(self.palette['header']))
        header_page.navigate_requested.connect(self.open_in_current_tab)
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
        self.reload_btn.clicked.connect(lambda: self.current_view().reload())
        self.home_btn.clicked.connect(lambda: self.open_in_current_tab(HOME_URL))
        self.new_tab_btn.clicked.connect(lambda: self.add_tab(HOME_URL, switch=True))
        self.close_btn.clicked.connect(self.close)

        self._shortcut("Ctrl+L", self.address.setFocus)
        self._shortcut("Ctrl+T", lambda: self.add_tab(HOME_URL, switch=True))
        self._shortcut("Ctrl+W", lambda: self.close_tab(self.tabs.currentIndex()))
        self._shortcut("Alt+Left", lambda: self.current_view().back())
        self._shortcut("Alt+Right", lambda: self.current_view().forward())
        self._shortcut("F5", lambda: self.current_view().reload())
        self._shortcut("Escape", self.close)

        stylesheet="""
          QMainWindow, QWidget#nativeBrowserRoot, QWidget#browserContent { background:#111516; color:#edf1ed; font-family:sans-serif; }
          QWidget#browserToolbar { background:#1a2022; border-bottom:1px solid #354144; }
          QToolButton { min-width:46px; max-width:46px; min-height:46px; max-height:46px; border:1px solid #354144; border-radius:8px; background:#222a2d; color:#edf1ed; font-size:20px; }
          QToolButton:hover { background:#2b3735; border-color:#8ed8ba; }
          QLineEdit { min-height:46px; border:1px solid #354144; border-radius:8px; background:#111516; color:#edf1ed; padding:0 14px; selection-background-color:#4a806e; font-size:15px; }
          QLineEdit:focus { border-color:#8ed8ba; }
          QTabWidget::pane { border:0; background:#111516; }
          QTabBar::tab { background:#1a2022; color:#aabbb4; padding:10px 14px; min-width:110px; max-width:220px; font-size:13px; }
          QTabBar::tab:selected { background:#26342f; color:#edf1ed; border-bottom:2px solid #8ed8ba; }
        """
        self.browser_stylesheet = stylesheet
        self._sync_display_scale(force=True)

        self.startup_timer = QTimer(self)
        self.startup_timer.setSingleShot(True)
        self.startup_timer.timeout.connect(self._startup_failed)
        self.startup_timer.start(20000)
        # A shown offscreen surface lets WebEngine paint at the final viewport
        # size without covering the kiosk with an uninitialised window.
        self.setAttribute(Qt.WidgetAttribute.WA_DontShowOnScreen, True)
        self.showFullScreen()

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
        QMessageBox.warning(None, 'Web Browser', 'The Bothy header could not load. Reload the Bothy page and try again.')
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

    def _sync_display_scale(self, force=False) -> None:
        scale = logical_zoom(self.display_scale, self.devicePixelRatioF())
        if not force and abs(scale - self.ui_scale) < .001:
            return
        self.ui_scale = scale
        self.header.setZoomFactor(scale)
        for index in range(self.tabs.count()):
            self.tabs.widget(index).setZoomFactor(scale)
        stylesheet = self.browser_stylesheet
        colors = {'#111516':'bg', '#1a2022':'panel', '#222a2d':'raised', '#354144':'line',
                  '#edf1ed':'text', '#aabbb4':'muted', '#8ed8ba':'accent', '#4a806e':'accent',
                  '#2b3735':'raised', '#26342f':'soft'}
        stylesheet = re.sub(r'#[0-9a-f]{6}', lambda m: self.palette.get(colors.get(m.group(), ''), m.group()), stylesheet)
        settings = (self.appearance or {}).get('settings', {})
        radius = {'rounded':8, 'compact':4, 'tactical':2}.get(settings.get('corners'), 8)
        stylesheet = stylesheet.replace('border-radius:8px', 'border-radius:'+str(radius)+'px')
        if settings.get('density') == 'compact':
            stylesheet = stylesheet.replace('46px', '44px')
        self.setStyleSheet(re.sub(r'(\d+(?:\.\d+)?)px', lambda m: str(max(1, round(float(m.group(1))*scale)))+'px', stylesheet))
        self.toolbar_layout.setContentsMargins(*(round(value*scale) for value in (8, 6, 8, 6)))
        self.toolbar_layout.setSpacing(max(1, round(6*scale)))
        self._refresh_icons()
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
    def _button(text: str, tooltip: str) -> QToolButton:
        button = QToolButton()
        button.setText(text)
        button.setToolTip(tooltip)
        return button

    def _refresh_icons(self):
        shapes = [
            (self.back_btn, [[(15,5),(8,12),(15,19)],[(8,12),(21,12)]]),
            (self.forward_btn, [[(9,5),(16,12),(9,19)],[(3,12),(16,12)]]),
            (self.reload_btn, [[(20,3),(20,9),(14,9)]]),
            (self.home_btn, [[(3,11),(12,3),(21,11)],[(6,9),(6,21),(18,21),(18,9)],[(10,21),(10,15),(14,15),(14,21)]]),
            (self.new_tab_btn, [[(12,4),(12,20)],[(4,12),(20,12)]]),
            (self.close_btn, [[(5,5),(19,19)],[(19,5),(5,19)]])
        ]
        for button, lines in shapes:
            pixmap=QPixmap(48,48);pixmap.fill(Qt.GlobalColor.transparent)
            painter=QPainter(pixmap);painter.setRenderHint(QPainter.RenderHint.Antialiasing)
            painter.scale(2,2)
            pen=QPen(QColor(self.palette['text']));pen.setWidthF(1.8)
            pen.setCapStyle(Qt.PenCapStyle.RoundCap);pen.setJoinStyle(Qt.PenJoinStyle.RoundJoin)
            painter.setPen(pen)
            for points in lines:
                line=QPainterPath();line.moveTo(*points[0])
                for point in points[1:]:line.lineTo(*point)
                painter.drawPath(line)
            if button is self.reload_btn:painter.drawArc(QRectF(4,4,16,16),35*16,285*16)
            painter.end();pixmap.setDevicePixelRatio(2)
            button.setText('');button.setIcon(QIcon(pixmap));button.setAccessibleName(button.toolTip())
            button.setIconSize(QSize(round(20*self.ui_scale),round(20*self.ui_scale)))

    def add_tab(self, url: QUrl, switch: bool = True) -> BrowserView | None:
        # Limit renderer memory without replacing an existing page.
        if self.tabs.count()>=6:
            QMessageBox.information(self, 'Tabs', 'Six tabs are open. Close a tab before opening another.')
            return None
        view = BrowserView(self.profile, self.tabs)
        index = self.tabs.addTab(view, "New tab")
        view.urlChanged.connect(lambda u, v=view: self._url_changed(v, u))
        view.loadFinished.connect(lambda _ok: self.update_navigation())
        view.title_for_tab.connect(lambda title, v=view: self._title_changed(v, title))
        if switch:
            self.tabs.setCurrentIndex(index)
        view.load(url)
        return view

    def _title_changed(self, view: BrowserView, title: str) -> None:
        index = self.tabs.indexOf(view)
        if index >= 0:
            clean = re.sub(r"\s+", " ", title).strip()
            self.tabs.setTabText(index, (clean[:28] + "…") if len(clean) > 29 else clean)

    def _url_changed(self, view: BrowserView, url: QUrl) -> None:
        if view is self.current_view():
            self.address.setText(url.toString())
            self.address.setCursorPosition(0)
            self.update_navigation()

    def current_view(self) -> BrowserView:
        widget = self.tabs.currentWidget()
        if not isinstance(widget, BrowserView):
            raise RuntimeError("no current browser tab")
        return widget

    def current_tab_changed(self, _index: int) -> None:
        if self.tabs.count() == 0:
            return
        view = self.current_view()
        self.address.setText(view.url().toString())
        self.address.setCursorPosition(0)
        self.update_navigation()

    def update_navigation(self) -> None:
        if self.tabs.count():
            history=self.current_view().history()
            self.back_btn.setEnabled(history.canGoBack())
            self.forward_btn.setEnabled(history.canGoForward())
        self.new_tab_btn.setEnabled(self.tabs.count()<6)

    def close_tab(self, index: int) -> None:
        if index < 0:
            return
        widget = self.tabs.widget(index)
        self.tabs.removeTab(index)
        if widget is not None:
            widget.deleteLater()
        if self.tabs.count() == 0:
            self.close()

    def navigate_from_bar(self) -> None:
        self.open_in_current_tab(normalize_url(self.address.text()))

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
    parser.add_argument("--url", default="https://duckduckgo.com/")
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
                window.open_in_current_tab(normalize_url(raw))
        window.raise_window()
        sock.disconnectFromServer()

    server.newConnection.connect(accept_connection)
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
