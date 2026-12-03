# npm scope validation — 3 December 2026

The unpublished runtime is now **`@manicharan.reddy/continuum@0.3.0`**. The owner supplied npm username `manicharan.reddy`; an actual `npm whoami` request to the public registry confirmed that exact account. The personal scope matches the authenticated username. No token, password or private npm configuration was printed or changed. Publication permission has not been exercised.

Updated the distribution builder, website Tools Setup install/update/uninstall commands, public release instructions and all old npm package/scope references in tracked source/documentation. The GitHub repository remains `KMCR41207/Continuum`; that is a repository owner, not the npm scope. Earlier artifact measurements remain labelled as superseded historical evidence rather than being attributed to the renamed artifact.

## Actual distribution checks

Only `node scripts/build-runtime.mjs` was rebuilt: 14 compiled modules. No website build, database migration, application functionality change or deployment occurred.

Final artifact: `artifacts/manicharan.reddy-continuum-0.3.0.tgz`.

- Package/version: `@manicharan.reddy/continuum@0.3.0`.
- Compressed size: **28,592 bytes**, 18 allowlisted files, 110,692 unpacked bytes.
- SHA-256: `65dcbb1032689a563175a2ebabfb7dfaeba0a05dcd7c7e0bb4c0232d49807289`.
- npm shasum: `cbc02f34a7c95ecc1308b8512d7e3e6bb95a29f3`.
- Three pinned direct dependencies; no package lifecycle scripts.
- File allowlist and recognized secret/developer-path scans passed for installed contents. No prior npm package name remains in packaged files. Pattern scans are not exhaustive proof that every possible secret format is absent.
- A clean local prefix installation completed with `--ignore-scripts`; npm installed 15 packages. The consumer package resolves its own runtime dependencies.
- Installed CLI `--version` and `--help` passed. The generated Windows `continuum.cmd` shim reports version 0.3.0.
- A real SDK client initialized the installed runtime over stdio and listed **24 tools**, including all five project synchronization tools. A `get_project_state` call reached a loopback HTTP fixture and returned the expected revision and untrusted-context wrapper.
- Both directory and final-tarball `npm publish --dry-run --access public --ignore-scripts` checks succeeded. The final tarball dry run reports the same package/version/size/shasum as the inspected artifact. **Neither command published anything.** npm normalizes the existing repository URL metadata during the directory dry run; this did not modify application logic or authorize publication.

The first registry identity attempt was denied by the restricted execution environment. A permitted network check then succeeded as `manicharan.reddy`; the earlier ENEEDAUTH report is no longer the current authentication state. An initial local packing-directory mistake was corrected and its accidental private-root archive removed before distribution validation. Only the runtime artifact named above is approved for review; nothing was uploaded.

Private checks/evidence remain in ignored artifacts: `npm-scope-validation.json`, pack/dry-run metadata and the disposable install prefix. User global installs, IDE settings and Continuum private state were not modified. The MCP smoke wrapper supplied a separate test home and a synthetic local fixture credential.

## Limits and approval

These are Windows local-tarball installation and MCP protocol/runtime checks. They do not establish public-registry installation, macOS/Linux compatibility, hosted synchronization persistence or interactive IDE exchanges. No public-registry install is claimed before publication. Website commands are changed in source, not deployed.

License remains **UNLICENSED**; no open-source license was invented. The owner must approve this licensing choice or provide a license before final release. Database/deployment release gates remain documented separately. The owner explicitly withheld publication approval for this turn. No npm publication, push or deployment was performed.

Intended package page after approved publication: https://www.npmjs.com/package/@manicharan.reddy/continuum.

Post-publication installation command (not yet asserted to work from the registry):

```sh
npm install -g @manicharan.reddy/continuum@0.3.0
```
