"""Stands in for rtl_sdr: noise at the right speed."""
import os, sys, time
while True:
    try:
        sys.stdout.buffer.write(os.urandom(65536))
        sys.stdout.buffer.flush()
    except OSError:
        sys.exit(0)
    time.sleep(.1)
