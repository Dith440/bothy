"""Stands in for multimon-ng: prints a packet after each second of sound."""
import itertools, sys
PACKETS = ["DL1ABC-9>APRS,WIDE1-1,WIDE2-1:!5231.20N/01324.60E>on the way to the hut", "DB0XYZ>APZ19,TCPIP*:@201830z5228.90N/01330.10E_225/004g009t041h87b10132",
           "DO2DEF-7>APDR16::DL1ABC-9 :Arrived, all well{12", "DK5GHI>APRS:>Monitoring 145.500", "DB0TVM>APN382:=/4OTi]<b:#  QDigipeater"]
for packet in itertools.cycle(PACKETS):
    if len(sys.stdin.buffer.read(44100)) < 44100:
        break
    print("APRS: " + packet, flush=True)
