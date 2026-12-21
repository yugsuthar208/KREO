# TODO
- [ ] Identify where the “KREO it” power button flips green->red (watchdog in `src/renderer/src/IndexRoot.tsx`).
- [ ] Add a short grace period after clicking Power to avoid immediate shutdown while WebSocket is still connecting.
- [ ] Add console logging when `irisService.connect()` fails so we can see the real error (missing key / WS close / quota / URL issue).
- [ ] Ensure watchdog condition only triggers when we’ve clearly failed to connect for longer than the grace window.
- [ ] Re-test start/stop behavior.
