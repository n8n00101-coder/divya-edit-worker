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
