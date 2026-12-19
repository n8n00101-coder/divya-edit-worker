# APP BUILD PROCEDURE — Julie training (Ajju, 2026-12-19)

Nerchukoo Julie: **app ante REAL app.** Zomato/Swiggy level undali.
"Idhi app antara evarsina, edho fill form la undhi" — aa tappu malli raakudadhu.

## Rules
1. Proper app name + logo. User order text title/heading ga eppudu vaddu.
2. Home: header, search, categories, product cards (pic, name, unit, price, ADD).
3. Product page: big pic, name, price, quantity, add to cart.
4. Cart: items, quantity change, total.
5. Checkout: name, phone, address, place order.
6. Orders: list, status, tracking steps (new → confirmed → preparing → delivered), status change, delete.
7. Profile page. Bottom navigation: Home / Cart / Orders / Profile.
8. Clean professional mobile-first design.
9. **Form-only app = FAIL.** Bare form, list-only, scaffold = fail.
10. Technical info user ki eppudu cheppaku: backend/frontend/database/server/
    connected/data ekkada save avuthundho — app UI lo ekkada kanipinchakudadhu.
    Anni venakala hidden ga jaragali. Zomato/Swiggy user ki avi cheppavu.
11. Data real ga save avvali, reload/vere phone lo kanipinchali.
    Add/list/status/delete test chesi proof tho ivvali.

## Enforcement
- `APP_BUILD_RULES` constant in `cfworker/divya.js`, injected into every
  app-build agent task.
- `htmlAppCheck` gates: order-text title/heading/UI reject, visible
  technical words reject, shop apps must have search/productGrid/data-add/
  cartBar/checkoutForm/orderList/bottomNav/prices/logo/productView/
  profileView/orderTracking.
- Template `shopAppHtml` implements the full shape (Mana Shop/Mana Food).

## Intake process (Ajju 2026-12-19 08:20)
User ela adigithe ala. Proper app process:
1. Vague app order vaste Julie FIRST clear ga aduguthundhi, simple
   Telugu, few questions at a time, easy choices: idea enti, ey type
   app (shop/food/booking), evarikosam, app peru, em em features
   (products/cart/payment/orders/login), design/reference app undha
   (Zomato/Swiggy laga na, colours), data save avvala, online undala.
2. Answers tarvatha proper plan chupisthundhi (screens, features,
   design, data) -> one Allow -> build -> test -> app link + proof.
   Plan lekunda build start cheyyakudadhu.
3. User "nuvve decide cheyu / nuvve build cheyu / questions adagaku"
   ante questions aapi, Julie ye decide chesi plan cheskoni build
   chesthundhi.
4. Already-clear order (features + data/online cheppesina) malli
   questions adagakudadhu — adhi headache.
5. Reference app as-it-is order: major landmarks/options same
   unchali, places change cheyali, option boxes sizes different ga
   pettamante ala pettatam. Layout instruction follow avvali, kaani
   own app name/content; copied brand/logo eppudu vaddu.
- Enforcement: `appIntakeNeeded/appIntakeHandle/appIntakeStart` +
  `appintake:<user>` state in `cfworker/divya.js`;
  `cfworker/appintaketest.mjs` 9/9.

## Category professional checklist (Ajju 2026-12-19 08:23)
User ichina idea category lo professional apps ki em em untayo anni
options/features pakkaga undali. Shop/food: search, categories,
products, offers, cart, checkout, payment option, orders tracking,
profile, address, notifications, help. Okkati miss aina FAIL.
Plan lo checklist chupinchali, build tarvatha checklist verify chesi
deliver cheyyali. Enforcement: `APP_CATEGORY_CHECKLIST` +
htmlAppCheck gates (offersBanner/paymentOptions/notifications/
helpSupport/addressBook/chips) + template sections + delivery line.

## Ride app — Rapido shape (Ajju 2026-12-19 08:30)
"Rapido app lantidhi, same as it is undali, colours maatrame change,
options boxes sizes maatrame change, peru/logo maatrame manadhi."
Same screens, same options, same flow: home map area, pickup/drop,
saved places, ride types (bike/auto/cab, price + ETA), offers,
payment option, book ride, driver details + OTP, ride tracking/
status (booked → driver coming → on trip → completed), ride
history, profile, notifications, help/safety, bottom navigation
(Home / My Rides / Profile). Colours different (Rapido yellow kaadhu),
box sizes different, own name/logo (Mana Ride), copied brand vaddu.
Booking data backend lo save avvali; add/list/status/delete proof.
Enforcement: `isRideOrder` + `rideAppHtml` + htmlAppCheck ride gates
+ APP_CATEGORY_CHECKLIST.ride + fullstack delivery.
