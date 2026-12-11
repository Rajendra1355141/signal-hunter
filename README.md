# Signal hunter

Roz apne aap chalne wala SETI signal hunter.

- **Data:** Breakthrough Listen open data (Green Bank Telescope, high-resolution files). Har din ek nearby taare ke ON/OFF cadence ka hissa padha jaata hai, sirf zaroori tukde HTTP range se.
- **Search:** De-Doppler narrowband search (0 se ±4 Hz/s drift, 10σ threshold), known insaani bands (GPS, satellite, mobile) ka filter, aur ON/OFF cadence test.
- **Result:** `docs/` me dashboard (GitHub Pages) aur `docs/decoder/` me Human-code + Alien/maths decoder.
- **Alert:** Sirf tab, jab cadence test paas karne wale signal me decoder ko message mile: repo me issue banta hai aur GitHub email bhejta hai.

Manual run: Actions → "Daily signal hunt" → Run workflow.
