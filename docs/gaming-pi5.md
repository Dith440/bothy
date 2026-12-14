# Games on Raspberry Pi 5

These are the settings tested on 64-bit Raspberry Pi OS with a Wayland desktop
and XWayland. Bothy selects XWayland for Dolphin automatically. The remaining
steps are manual repairs for the default Bothy data layout. Close Games and
back up any existing settings before editing. Merge only the relevant keys
and keep your existing controller mappings and save files.

## GameCube

If Dolphin 2503 reports a video backend error, check that XWayland is
installed and available in the kiosk session. The launcher tries Qt's
`xcb` plugin first and falls back to Wayland if the plugin cannot load.

If Player 1 is assigned to the trackpad and you want to use the keyboard,
change only the device in `/data/gaming/config/dolphin-user/Config/GCPadNew.ini`.

```ini
[GCPad1]
Device = XInput2/0/Virtual core pointer
```

With the tested bindings, arrows move, Enter starts, X and Z press A and B,
and Esc exits. If a first-run statistics prompt blocks input behind the game,
you can decline reporting in `/data/gaming/config/dolphin-user/Config/Dolphin.ini`.

```ini
[Analytics]
PermissionAsked = True
Enabled = False
```

## RetroArch

Each time a game or the RetroArch menu starts, Bothy makes sure that RetroArch
keeps saves, save states and screenshots in `/data/gaming` and looks for BIOS
files in `/data/gaming/bios`. Files in RetroArch's own folders are copied over
first, and a folder you chose yourself stays. Bothy also switches on
RetroArch's SaveRAM autosave (every 10 seconds) once; you can switch it off
again in RetroArch under Settings, Saving.

To keep the play history in `/data/gaming` too, close RetroArch and set these
entries in `/data/gaming/config/retroarch.cfg`:

```ini
content_history_path = "/data/gaming/config/content_history.lpl"
content_favorites_path = "/data/gaming/config/content_favorites.lpl"
content_image_history_path = "/data/gaming/config/content_image_history.lpl"
content_music_history_path = "/data/gaming/config/content_music_history.lpl"
content_video_history_path = "/data/gaming/config/content_video_history.lpl"
```

## Nintendo 64

If the N64 core is missing, run `sudo bothy-gaming-install-n64-core --yes`.
For ParaLLEl N64, the following options avoided a hang on exit with the
default graphics plugin. Set them in the desktop user's
`~/.config/retroarch/config/ParaLLEl N64/ParaLLEl N64.opt`.
Create the parent folder if needed.

```ini
parallel-n64-cpucore = "dynamic_recompiler"
parallel-n64-gfxplugin = "angrylion"
```

## PlayStation 2 (experimental)

The stock Play! core failed to initialize video on the tested Pi 5.
The [Pi 5 patch](../tools/gaming/play-pi5-gles31.patch) requests OpenGL ES 3.1
and limits the framebuffer to native resolution. Bothy prefers the resulting
`play_ps2_pi5_libretro.so` and leaves the stock core available.

To reproduce the build, start in the Bothy source directory on a Pi 5.
This downloads build tools and the pinned Play! 0.77 source. Run the build
as the desktop user. The last step skips an existing Pi-specific core.

```bash
(
  set -eu
  patch_file="$PWD/tools/gaming/play-pi5-gles31.patch"
  test -r "$patch_file"
  sudo apt-get install --no-install-recommends --no-remove build-essential git cmake \
    pkg-config ca-certificates patch file binutils libcurl4-openssl-dev libgl1-mesa-dev \
    libglu1-mesa-dev libalut-dev libevdev-dev libsqlite3-dev zlib1g-dev libegl-dev libgles-dev
  work=$(mktemp -d "$HOME/bothy-play.XXXXXXXX")
  echo "Build directory: $work"
  cd "$work"
  rev=fa75cea31a33f5ab7a2008ed0d90dc74353e9cef
  git init -q play
  git -C play remote add origin https://github.com/jpd002/Play-.git
  git -C play fetch --depth 1 origin "$rev"
  git -C play checkout -q --detach FETCH_HEAD
  test "$(git -C play rev-parse HEAD)" = "$rev"
  git -C play submodule update --init --recursive --depth 1 --jobs 3
  git -C play apply "$patch_file"
  cmake -S play -B build -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_POSITION_INDEPENDENT_CODE=ON -DCMAKE_INTERPROCEDURAL_OPTIMIZATION=OFF \
    -DCMAKE_C_FLAGS=-mcpu=cortex-a76 -DCMAKE_CXX_FLAGS=-mcpu=cortex-a76 \
    -DBUILD_PLAY=OFF -DBUILD_PSFPLAYER=OFF -DBUILD_TESTS=OFF \
    -DBUILD_LIBRETRO_CORE=ON -DUSE_GLES=ON
  nice -n 10 cmake --build build --target play_libretro --parallel 2
  core=$(find build -type f -name play_libretro.so)
  test -f "$core"
  sudo mkdir -p /usr/local/lib/libretro
  sudo cp -n "$core" /usr/local/lib/libretro/play_ps2_pi5_libretro.so
)
```

After installation, check Games → Setup and test a game you own.
The build directory can be removed after verification. The Pi 5 test
covered frame rendering and clean exit with a small test program.
Compatibility and speed vary by title.
