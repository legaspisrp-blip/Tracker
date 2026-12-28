// ============================================================================
// wallet-art.js — The wallet drawing, shared by the app and the recap film.
//   Every mood's parts are in the drawing; data-mood on the wrapper picks them.
// ============================================================================
(function (root) {
  const back = '<svg class="wl-back" viewBox="0 0 320 300" aria-hidden="true"><rect x="38" y="78" width="236" height="150" rx="26" fill="#5f2f1f"/><rect x="46" y="86" width="220" height="60" rx="18" fill="#43200f"/></svg>';
  const front = '<svg class="wl-front" viewBox="0 0 320 300" aria-hidden="true">'
    // legs in tsinelas
    + '<g class="wl-legs" stroke="#5f2f1f" stroke-width="11" stroke-linecap="round" fill="none"><path d="M112 250V274"/><path d="M196 250V274"/></g>'
    + '<g><rect x="88" y="274" width="44" height="11" rx="5.5" fill="#2456c9"/><path d="M98 275q10-13 22 0" stroke="#f6c445" stroke-width="5" fill="none"/><rect x="174" y="274" width="44" height="11" rx="5.5" fill="#2456c9"/><path d="M184 275q10-13 22 0" stroke="#f6c445" stroke-width="5" fill="none"/></g>'
    + '<path class="wl-arm wl-arm-l" d="M42 186Q14 196 20 226" stroke="#5f2f1f" stroke-width="11" stroke-linecap="round" fill="none"/>'
    + '<path class="wl-arm wl-arm-r" d="M272 206Q302 212 300 240" stroke="#5f2f1f" stroke-width="11" stroke-linecap="round" fill="none"/>'
    // pocket and stitching
    + '<path d="M34 134q0-14 14-14h216q14 0 14 14v92q0 30-30 30H64q-30 0-30-30z" fill="#a9562f"/><path d="M34 134q0-14 14-14h216q14 0 14 14v12H34z" fill="#bb6638"/>'
    + '<path d="M46 144v80q0 20 20 20h180q20 0 20-20v-80" fill="none" stroke="#f0c493" stroke-width="3" stroke-linecap="round" stroke-dasharray="9 7"/>'
    // clasp
    + '<path d="M292 162h-42a22 22 0 0 0 0 44h42q8 0 8-8v-28q0-8-8-8z" fill="#5f2f1f"/><circle cx="254" cy="184" r="10" fill="#f6c445"/><circle cx="251" cy="181" r="3.2" fill="#fff" opacity=".8"/>'
    // face
    + '<g class="wl-eyes"><g class="wl-open"><circle cx="112" cy="182" r="16" fill="#fff"/><circle cx="178" cy="182" r="16" fill="#fff"/><g class="wl-pupils" fill="#2b140a"><circle cx="112" cy="182" r="8.5"/><circle cx="178" cy="182" r="8.5"/><circle cx="115" cy="178" r="2.8" fill="#fff"/><circle cx="181" cy="178" r="2.8" fill="#fff"/></g></g>'
    + '<g class="wl-shut" fill="none" stroke="#2b140a" stroke-width="5" stroke-linecap="round"><path d="M99 184q13 10 26 0"/><path d="M165 184q13 10 26 0"/></g><g class="wl-joy" fill="none" stroke="#2b140a" stroke-width="5" stroke-linecap="round"><path d="M99 188q13-16 26 0"/><path d="M165 188q13-16 26 0"/></g></g>'
    + '<g class="wl-brows" fill="none" stroke="#2b140a" stroke-width="5" stroke-linecap="round"><path d="M96 163l24-8"/><path d="M194 163l-24-8"/></g>'
    + '<g fill="#e8836a" opacity=".75"><ellipse cx="90" cy="206" rx="9" ry="5.5"/><ellipse cx="200" cy="206" rx="9" ry="5.5"/></g>'
    + '<path class="wl-m wl-m-smile" d="M131 206q14 13 28 0" fill="none" stroke="#2b140a" stroke-width="5" stroke-linecap="round"/><path class="wl-m wl-m-frown" d="M133 215q12-10 24 0" fill="none" stroke="#2b140a" stroke-width="5" stroke-linecap="round"/>'
    + '<g class="wl-m wl-m-cheer"><path d="M128 203h34q-2 24-17 24t-17-24z" fill="#2b140a"/><path d="M136 219q9-6 18 0-4 7-9 7t-9-7z" fill="#e8836a"/></g>'
    + '<path class="wl-sweat" d="M214 152q9 13 0 19-10-5 0-19z" fill="#7cc0ff"/>'
    // hands over eyes, for the password field
    + '<g class="wl-hands"><path d="M42 200Q58 176 104 184" stroke="#5f2f1f" stroke-width="13" stroke-linecap="round" fill="none"/><path d="M250 214Q236 178 188 184" stroke="#5f2f1f" stroke-width="13" stroke-linecap="round" fill="none"/><circle cx="110" cy="183" r="20" fill="#7a3f28"/><circle cx="180" cy="183" r="20" fill="#7a3f28"/></g></svg>';
  root.WALLET_ART = { back, front };
})(window);
