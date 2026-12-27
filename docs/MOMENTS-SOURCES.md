# Moments sources and permission registry

Source identity is the account, not the group name. The registry is
`data/moments/permission-registry.json`; the account list is
`data/moments/sources.json`.

## Official accounts

| Source | Group | Account | URL | Grant | Basis | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Instagram | IVE | `ivestarship` | https://www.instagram.com/ivestarship/ | `grant-ive-instagram-official` | official-account | pending-review |
| Instagram | KiiiKiii | `kiii_kiii` | https://www.instagram.com/kiii_kiii/ | `grant-kiiikiii-instagram-official` | official-account | pending-review |
| X | IVE | `IVEstarship` | https://x.com/IVEstarship | `grant-ive-x-official` | official-account | pending-review |
| X | KiiiKiii | `KiiiKiii` | https://x.com/KiiiKiii | `grant-kiiikiii-x-official` | official-account | pending-review |
| Berriz | IVE | `IVE` | https://berriz.ai/ | `grant-ive-berriz-official` | official-account | pending-review |
| Berriz | KiiiKiii | `KiiiKiii` | https://berriz.ai/ | `grant-kiiikiii-berriz-official` | official-account | pending-review |

Every official grant is `pending-review`, `account_verified: false` and covers
both group and every member (`scope.members: []`). This is intentional: the
preview must not imply that permission was already granted.

## Preview grants

| Grant | Source | Account | Group | Status |
| --- | --- | --- | --- | --- |
| `grant-preview-instagram-ive` | instagram | `ivestarship` | IVE | active |
| `grant-preview-instagram-kiiikiii` | instagram | `kiii_kiii` | KiiiKiii | active |
| `grant-preview-x-ive` | x | `IVEstarship` | IVE | active |
| `grant-preview-x-kiiikiii` | x | `KiiiKiii` | KiiiKiii | active |
| `grant-preview-berriz-ive` | berriz | `IVE` | IVE | active |
| `grant-preview-berriz-kiiikiii` | berriz | `KiiiKiii` | KiiiKiii | active |

Preview grants can only admit `preview: true` rows with `placeholder: true`
media. They are refused for a `live` dataset.

## Adding or restoring a source

1. Confirm the real account title and the group from the platform, not from a
   fan repost.
2. Add the account to `data/moments/sources.json` with an `https` URL and a
   grant id.
3. Add a grant with basis, scope, evidence URL, `verified_at` and either
   `expires_at` or a documented permanent licence.
4. Run `python3 -m scripts.moments.verify_accounts --allow-network`; only a
   `confirmed` result may be applied.
5. Activate with `--apply --reviewer "<owner>"`, then verify and rebuild the
   snapshot.

Fan accounts, reposts, mirrors and other artists are never registered. A row
whose uploader account is not in the registry is refused by `check_permission`.
