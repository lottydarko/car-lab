# CAR LAB — separate Studio app (Lotty directive, Nov 26, 2026)

## The simulation (his language)
In this app, only the vehicles exist. A blank white room, plain light, nothing
else: one taxi, one bus, one bus shelter, one metro poster frame. The vehicles
carry the city's advertising on real signs — the taxi's lit roof sign, the
bus's side banner, the shelter and metro posters — using the real art in
public/assets/ads. Sponsors rotate per vehicle. The bus destination board
keeps its route job. Nothing else in the world exists here; every resource
goes to the signs.

## Builder's Notes (machine layer)
- This pack IS the app's import base: src/sim/carModel.ts (createHeroCar),
  src/sim/trafficSystem.ts (taxi/bus/shelter/poster builders), src/sim/textures.ts
  (TextureLibrary — carModel's only local dependency), src/sim/adAssets.ts
  (the ad-art loader pattern to reuse).
- Art: public/assets/ads/{strips,posters,billboards} — strips are the bus
  banners (~4:1), posters are shelter/metro (vertical), billboard art may
  feed the taxi roof sign (~2.5:1, solid dark background).
- ONE file back: src/sim/trafficSystem.ts, same name, same path. It gets
  traced and patched into the full engine by Muse afterward.
- Do not touch: carModel.ts geometry, the destination-board route logic,
  physics (not present in this app), the adAssets loader contract.
- Proof: white-room stills of taxi + bus + shelter + metro frame with the
  signs lit; 3-line report (assets placed, frame cost, anything changed
  outside trafficSystem.ts — should be nothing).
