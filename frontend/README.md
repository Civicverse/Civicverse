# 🎨 Civicverse Frontend: The Hub

## 🚀 Overview
The Civicverse frontend, known as **The Hub**, is a React-powered dashboard and non-custodial wallet interface. It serves as the primary entry point for users to manage their **CivicID**, access the **Civic Vault**, and bridge into the Godot Foyer.

### 🎯 Key Features
- **Civic Vault:** Secure local encryption (PBKDF2/AES-256) for identity secrets.
- **Browser identity storage:** Additive P-256 signing/encryption keys, encrypted with the CivicID password; local conversation history is encrypted at rest.
- **P2P presence:** Trystero over public Nostr relays, with scaled WebRTC presence and CivicID-signed updates; existing PeerJS/WebSocket lobby paths remain available.
- **Vault media persistence:** Audio/video uploads are stored in OPFS with IndexedDB fallback and restored for local playback, Foyer FM, CivicWatch, and Godot billboards.
- **Identity backup:** Encrypted JSON export/restore for CivicID keys and local identity records.
- **P2P media seeding:** Browser Vault uploads are seeded with WebTorrent and announced through signed Trystero state while the app is open.
- **PoP Verification:** Integrated UI for the Proof-of-Personhood peer verification flow.
- **Mining Dashboard:** Real-time telemetry for community mining and treasury stats.
- **Foyer Bridge:** Seamless integration with the Godot-powered 3D Hub.

---

## 🏗 Technology Stack
- **Framework:** React 18
- **Build Tool:** Vite
- **Styling:** Tailwind CSS (Modern aesthetic)
- **State Management:** React Hooks & Context API
- **Local Storage:** IndexedDB (for secure vault data)
- **P2P Signaling:** Trystero/Nostr (presence only)

Social profiles, feeds, friend actions, and DM delivery still use the existing `/api/social` backend; encrypted local history is not end-to-end P2P delivery. Browser Vault media persists locally and is seeded while the app is open. The backend Vault Node seeds files from `data/vault/` and publishes signed media announcements and uptime heartbeats; incoming peer media is discovery-only and is not yet integrated into playback or the Vault UI. The vulnerable upstream `ip` dependency is replaced with a private compatibility shim that implements only the IPv4 integer formatter needed by `bittorrent-tracker`; the production dependency audit is clean.

The backend and production frontend build images use Node 22. Docker deployments should publish TCP and UDP port `6881` for WebTorrent peers in addition to the existing API (`3003`) and WebSocket (`8080`) ports.

---

## 🛠 Getting Started

### Local Development
```bash
# Navigate to frontend directory
cd frontend

# Install dependencies
npm install

# Start the Vite development server
npm run dev
```
The application will be available at `http://localhost:3000` by default.

---

## 📁 Directory Structure
- `src/components/`: Reusable UI components.
- `src/pages/`: Main application views (Vault, Mining, Foyer).
- `src/context/`: Global state providers for identity and wallet.
- `public/`: Static assets and the exported Godot Foyer build.

---

## 🤝 Contribution
When contributing to the frontend, maintain the established aesthetic. Ensure all components are responsive and all identity-related operations are performed locally and securely.
