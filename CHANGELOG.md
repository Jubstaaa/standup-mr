# Changelog

All notable changes to standup-mr are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[semantic versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.0](https://github.com/Jubstaaa/standup-mr/compare/standup-mr-v1.2.0...standup-mr-v1.3.0) (2026-12-04)


### Features

* add a GitHub provider, and stop discarding a whole working day ([c4f48c4](https://github.com/Jubstaaa/standup-mr/commit/c4f48c48f957fdd4b83f40fbcf927427ddbd30a9))
* add a project icon and reference it from server.json ([35e375c](https://github.com/Jubstaaa/standup-mr/commit/35e375cd79cc90277f23e154e3f5c51287f21e84))
* add day resolution and localized date labels ([ca2f9d8](https://github.com/Jubstaaa/standup-mr/commit/ca2f9d89ea460c4e10a73f9aaf5e5118eff548b3))
* add deterministic markdown digest renderer ([51af113](https://github.com/Jubstaaa/standup-mr/commit/51af113992727b8b9b5a1d3972afba92659f6ffc))
* add GitLab identity, event, merge request and review queries ([8e7fa22](https://github.com/Jubstaaa/standup-mr/commit/8e7fa22e21a37dc0257bdca2fcf69b6e2483ba94))
* add mcp and instructions CLI commands ([b9956c3](https://github.com/Jubstaaa/standup-mr/commit/b9956c37df10975489f8824ec4305ae13fc93bfe))
* add MCP server wrapper ([f982ba2](https://github.com/Jubstaaa/standup-mr/commit/f982ba2196b1ac12d624015285c8d8436b9c6778))
* add merge request buckets and missing-pipeline detection ([1e9e59a](https://github.com/Jubstaaa/standup-mr/commit/1e9e59a2ca181484b803dd79addcee2e528afc83))
* add project scaffold and config resolution ([c40d71f](https://github.com/Jubstaaa/standup-mr/commit/c40d71fdfd49830320c4e3259995f1352c9b5d1d))
* add shared types, provider interface and GitLab HTTP client ([2c3a2f9](https://github.com/Jubstaaa/standup-mr/commit/2c3a2f99c29aeb794344b3e7c3e1969e18627c9d))
* add Slack and Discord webhook delivery ([a8c34ff](https://github.com/Jubstaaa/standup-mr/commit/a8c34ff70cc3223ada13e0bc154eb003ab176133))
* assemble the standup report and add the fetch command ([7b89aa2](https://github.com/Jubstaaa/standup-mr/commit/7b89aa2b4b47b31eca8337dde6147950f373189b))
* diagnose blockers from failed CI job traces ([e0398b6](https://github.com/Jubstaaa/standup-mr/commit/e0398b6eff86489068bb99b9145e7a660fbc9d4a))
* expose the provider choice through the cli, mcp and digest ([c8a9ac5](https://github.com/Jubstaaa/standup-mr/commit/c8a9ac58632c3296c8c519ad2bcdb70f641c23a9))
* **github:** add the transport layer and identity ([3be0435](https://github.com/Jubstaaa/standup-mr/commit/3be0435d2f37c5cb59e4df093308cf070f2ed025))
* **github:** bucket open pull requests from check runs and reviews ([f4b2c03](https://github.com/Jubstaaa/standup-mr/commit/f4b2c038051c660aa1ba67cfb002fc0bb73f9c27))
* **github:** collect pending review requests ([4072ac2](https://github.com/Jubstaaa/standup-mr/commit/4072ac283898e3aab23bf1e4e9bdee7396a135c6))
* **github:** diagnose failed checks from the actions job log ([838798d](https://github.com/Jubstaaa/standup-mr/commit/838798da276d5c04a268558c6e0936011c000a0e))
* **github:** map the activity feed onto the report contract ([62bd945](https://github.com/Jubstaaa/standup-mr/commit/62bd945a606dad7e468e2fafa48fb648be652181))
* install as a claude code plugin ([07e42f0](https://github.com/Jubstaaa/standup-mr/commit/07e42f07b111c5d2d6fd9c1f414156c49d7728d0))
* **mcp:** declare tool annotation hints ([41e7ee7](https://github.com/Jubstaaa/standup-mr/commit/41e7ee7148cdc16f430edc16c4384056a019cbc2))
* **mcp:** expose posting a note and reading the note-writing rules ([4921bcb](https://github.com/Jubstaaa/standup-mr/commit/4921bcb5fe732edfd9e56ae04071e80dfab8c51e))
* **mcp:** let the tool choose provider, host and language ([5065234](https://github.com/Jubstaaa/standup-mr/commit/50652345c91317aa04ac38ad6a147d7b1ca39275))
* **notify:** support Google Chat webhooks ([cc40673](https://github.com/Jubstaaa/standup-mr/commit/cc40673bed36b9cd0f6c73ba8d756378d6a2d849))
* offer a standup prompt as a one-click command ([a4582c6](https://github.com/Jubstaaa/standup-mr/commit/a4582c651004904bcac3a0cb101e8f72afc6c1f2))
* **providers:** pick the provider from flags, env or cli login ([b550379](https://github.com/Jubstaaa/standup-mr/commit/b5503790b933a98af8e7973f2f1f0fd6160cc33a))
* **remote:** answer discovery requests without a token ([#23](https://github.com/Jubstaaa/standup-mr/issues/23)) ([00dca9e](https://github.com/Jubstaaa/standup-mr/commit/00dca9e4d548ce8d19be6eef78eb20cc11d0bf82))
* **remote:** flag unrecognized apps on the connect page ([c032345](https://github.com/Jubstaaa/standup-mr/commit/c0323459e93774ca3d76a5a1bc2204f82631edb9))
* **remote:** flag unrecognized apps on the connect page ([0ea7294](https://github.com/Jubstaaa/standup-mr/commit/0ea729492a3e63deec03cfc424e69f2a9649a970))
* **remote:** hosted MCP server for claude.ai web and mobile ([43104c2](https://github.com/Jubstaaa/standup-mr/commit/43104c2a0f6114ee6d0406578e2e9e5f14d01585))
* **remote:** let anyone set up sign-in for their company's GitLab or GitHub Enterprise ([208a94b](https://github.com/Jubstaaa/standup-mr/commit/208a94b776075b05cee3911c9e106036f629131a))
* **remote:** OAuth-protected remote MCP server for claude.ai ([9496847](https://github.com/Jubstaaa/standup-mr/commit/949684733ac39896e7824e7c8410ac5dc6fa0619))
* **remote:** post a compact chat digest on schedule ([e3e0083](https://github.com/Jubstaaa/standup-mr/commit/e3e0083f15e41ccfccfa3b361bb2f8e6101efce8))
* **remote:** post a compact chat digest on schedule ([b9130cb](https://github.com/Jubstaaa/standup-mr/commit/b9130cb076554edbff6cfc87d05db775b84c0f6f))
* **remote:** post the standup digest to the webhook on a schedule ([8cfab14](https://github.com/Jubstaaa/standup-mr/commit/8cfab14ab18d8ed5140b000c0d35cde9c8e61a58))
* **remote:** privacy policy, support page and tool titles ([375403d](https://github.com/Jubstaaa/standup-mr/commit/375403db1a129129856c5d6334cc45b540fe508b))
* **remote:** privacy policy, support page and tool titles for directory listings ([b0580ea](https://github.com/Jubstaaa/standup-mr/commit/b0580ea344562487f690ea47cd381eeec1cf98c9))
* **remote:** project icon and a redesigned connect page ([15de079](https://github.com/Jubstaaa/standup-mr/commit/15de07925d876e24b6cd8f56c83f3b956d7992f4))
* **remote:** redesign the connect page as a consent screen ([d5ae355](https://github.com/Jubstaaa/standup-mr/commit/d5ae35562cd66148479d0e3efb33bf10bb7ff0e1))
* **remote:** scheduled posting of the standup digest ([b3a8f61](https://github.com/Jubstaaa/standup-mr/commit/b3a8f614df4679606b341146f1b437df409b322c))
* **remote:** self-service sign-in for self-hosted GitLab and GitHub Enterprise ([7327f02](https://github.com/Jubstaaa/standup-mr/commit/7327f02e17141c83a6d0e5c998702cae90d26dee))
* **remote:** serve the project icon and declare it in serverInfo ([9134de1](https://github.com/Jubstaaa/standup-mr/commit/9134de1cf7ea915017879d2581666b8d538d97ec))
* standup prompt as a one-click command ([88a9c90](https://github.com/Jubstaaa/standup-mr/commit/88a9c9087421a7c9717a6a940a5a8604d6664177))
* **trace:** read github actions log formatting ([dd9959b](https://github.com/Jubstaaa/standup-mr/commit/dd9959b33cbf333cbf92fe5341ebd1c0a72359c7))
* **types:** carry the provider kind through the report ([c9cade6](https://github.com/Jubstaaa/standup-mr/commit/c9cade662f339a9cec4a7dcb18e9c87314b034d0))


### Bug Fixes

* bind the env token to its host (token exfiltration) ([#21](https://github.com/Jubstaaa/standup-mr/issues/21)) ([cd855eb](https://github.com/Jubstaaa/standup-mr/commit/cd855eb6f8c9244b0bd4512235f16eadb068aec2))
* **buckets:** treat a canceled pipeline as blocked, not ready ([ce2466f](https://github.com/Jubstaaa/standup-mr/commit/ce2466f244e76030101840a2320a8dadc8d01a43))
* **build:** emit the MCP server entry ([a4c8f35](https://github.com/Jubstaaa/standup-mr/commit/a4c8f35802289fb1610ff45f50d61f5661f4d81e))
* **cli:** guard auto-invocation to the process entry point ([f2f7d7e](https://github.com/Jubstaaa/standup-mr/commit/f2f7d7e43d65cadb9d9a92b5f1657e27878d6675))
* **cli:** report a rejected main instead of leaving it unhandled ([c64d0d6](https://github.com/Jubstaaa/standup-mr/commit/c64d0d60d11e2000a8c2f423c9e964304623bab3))
* **cli:** resolve the entry symlink so the published binary runs ([a5f9a97](https://github.com/Jubstaaa/standup-mr/commit/a5f9a97d2ee8d17d2bcc7bf431a8e969cfc71117))
* **cli:** run the mcp subcommand from source ([c18022a](https://github.com/Jubstaaa/standup-mr/commit/c18022a3a0f183554409c1ea3dc0a58c518dd97d))
* **config:** resolve the glab host from auth status, not the default ([cd3e857](https://github.com/Jubstaaa/standup-mr/commit/cd3e8572ddb71e142a775cbedab529625c3cb9ca))
* **config:** surface a cli timeout or crash instead of reporting no token ([db52dee](https://github.com/Jubstaaa/standup-mr/commit/db52dee21a4ec872784473aec6a868409257e38b))
* **core:** bound provider reads, surface warnings and make output safe ([23bc5c5](https://github.com/Jubstaaa/standup-mr/commit/23bc5c537be23d9d69def7488b247b585797d8a2))
* **dates:** treat today as the user's local day ([e717a96](https://github.com/Jubstaaa/standup-mr/commit/e717a967dcfdfa10e01ff2de563a0d04fd6b063e))
* **deps:** update cross-spawn to 7.1 for GHSA-ghv9-86vm-4v8m ([#102](https://github.com/Jubstaaa/standup-mr/issues/102)) ([944dd05](https://github.com/Jubstaaa/standup-mr/commit/944dd057b82eb04f9efc1880ba05b75dca0cf8d9))
* **github:** diagnose every failed conclusion and never suppress the check-run fallback ([204972e](https://github.com/Jubstaaa/standup-mr/commit/204972ea221c22031b0e69c178b5881fd289c0e5))
* **github:** report the empty events feed through onWarning, not stderr ([e6a6832](https://github.com/Jubstaaa/standup-mr/commit/e6a683226b08b4ece8e7cc4116a84d1d326e803c))
* **github:** skip pull requests whose detail fetch 404s ([84600b1](https://github.com/Jubstaaa/standup-mr/commit/84600b17691c0ba41ae663bdce7266060b7cc61d))
* **github:** survive an opaque log redirect and pin redirect: 'manual' ([68f9d3a](https://github.com/Jubstaaa/standup-mr/commit/68f9d3af48c5e89f844627bc8cca2c12a252a350))
* **gitlab:** date events and merge requests on the local wall clock ([1c0c8dd](https://github.com/Jubstaaa/standup-mr/commit/1c0c8dd625b8cb885b8b72f44f890ee56ef0b664))
* **gitlab:** head pipeline and log stream markers; release 1.0.1 ([4cabcc2](https://github.com/Jubstaaa/standup-mr/commit/4cabcc24a9a30c84a3ae8a441d0f2e2ca184cc4a))
* **gitlab:** read the MR's head pipeline and strip log stream markers ([f2e9246](https://github.com/Jubstaaa/standup-mr/commit/f2e92465c414fe82078ff3072bf89f843c1fc609))
* **gitlab:** send the token as a bearer so OAuth tokens are accepted ([c719cda](https://github.com/Jubstaaa/standup-mr/commit/c719cdab693db3f0b2834996e016f2dccb78049b))
* **gitlab:** send the token as a bearer so OAuth tokens are accepted ([7775a2b](https://github.com/Jubstaaa/standup-mr/commit/7775a2bd92da09667b0288b858ceae25c31f040f))
* **mcp:** explain the missing optional dependency ([2f0e538](https://github.com/Jubstaaa/standup-mr/commit/2f0e5383fbc31ffe4d07d9395a89a7e73e3363d9))
* **mcp:** report the real package version, not a hardcoded 0.3.0 ([8ec822b](https://github.com/Jubstaaa/standup-mr/commit/8ec822b50686b16b20a32e51a005b0033194fe7b))
* **notify:** accept versioned discord paths and stop google chat mentions safely ([f6df435](https://github.com/Jubstaaa/standup-mr/commit/f6df43527f3dbec0d18366379f9a232fa88bc12b))
* **notify:** neutralise mentions and restrict webhooks to vetted endpoints ([95b27bb](https://github.com/Jubstaaa/standup-mr/commit/95b27bbf6202392de2b811173b4e5f36a54d9923))
* **notify:** rewrite Markdown for chats that do not render it ([29ed069](https://github.com/Jubstaaa/standup-mr/commit/29ed0695200e90ec2a2480632efbe2b0685aa6dc))
* **package:** ship a working tarball ([dde32d0](https://github.com/Jubstaaa/standup-mr/commit/dde32d07fb8d4a571d1a11b150558bbd839d9b87))
* **providers:** cap concurrent per-item api requests ([2b0b572](https://github.com/Jubstaaa/standup-mr/commit/2b0b572ae45af3e32a14afc3306c6efb2a983ac1))
* **providers:** cap response bodies read from provider hosts ([c35ade3](https://github.com/Jubstaaa/standup-mr/commit/c35ade3ab7d8e52e449bc272e079f957fb04091a))
* **providers:** demote STANDUP_PROVIDER below an explicit --host and validate it in place ([60323c6](https://github.com/Jubstaaa/standup-mr/commit/60323c647baf5af9a7496abe7734f6bc46180ce6))
* **providers:** name a secondary rate limit and stop an ambient token breaking gitlab ([bf3efdb](https://github.com/Jubstaaa/standup-mr/commit/bf3efdb95b60a4a49d97b86b5c3640181bfb1524))
* **providers:** never drop a red merge request from blockers ([a094007](https://github.com/Jubstaaa/standup-mr/commit/a09400765657dd442413aeb764e68b7930b0d26f))
* **providers:** resolve the host lazily so connect never probes gh/glab when it is given explicitly ([bc01fae](https://github.com/Jubstaaa/standup-mr/commit/bc01faed97316f5685e566b04168a6d5d94f34e6))
* **providers:** retry a transient failure and keep an undiagnosable blocker ([202d87c](https://github.com/Jubstaaa/standup-mr/commit/202d87ca340ce870cb8b2c8300a7802f75d788ee))
* **providers:** say when a log was truncated or a body was not json ([170af36](https://github.com/Jubstaaa/standup-mr/commit/170af3622dd28765cd756e8cfdd8c8a419add934))
* **providers:** surface auth and rate-limit failures instead of an empty report ([170aa7c](https://github.com/Jubstaaa/standup-mr/commit/170aa7c293e53ae262e7b7600e656e22f377dfd1))
* **release:** create the pack destination before packing ([#72](https://github.com/Jubstaaa/standup-mr/issues/72)) ([ea4e857](https://github.com/Jubstaaa/standup-mr/commit/ea4e857247148cf0b19d70b55e89fbc1d693d2e8))
* **remote:** bind the connect page to its browser and pin SSRF checks to the socket ([67b756d](https://github.com/Jubstaaa/standup-mr/commit/67b756d82f62e748f22eb929d40e4dfea5abe94e))
* **remote:** bound outbound requests, harden scheduler and shutdown ([caba04c](https://github.com/Jubstaaa/standup-mr/commit/caba04c17e6721f4ab08918ebe722cd06535fe16))
* **remote:** check IP-literal and redirect targets, keep the opener for popup logins ([be97255](https://github.com/Jubstaaa/standup-mr/commit/be972556171b9600dc301fe76ca7a2c640a83655))
* **remote:** claim schedule runs atomically and record skipped ones ([a4bdcd6](https://github.com/Jubstaaa/standup-mr/commit/a4bdcd65be1c833c032bf2afc760808b8def5a0b))
* **remote:** claim token refreshes and classify refusals precisely ([d6b6c04](https://github.com/Jubstaaa/standup-mr/commit/d6b6c04a78af305314b089d6e4919ab4d5a4d346))
* **remote:** exit 1 when a shutdown step throws ([676621c](https://github.com/Jubstaaa/standup-mr/commit/676621c53a6385a6b3f35580a6cc1b08ba8e7f3a))
* **remote:** expect GitHub's real OAuth issuer on the callback ([b2af947](https://github.com/Jubstaaa/standup-mr/commit/b2af94774dd648505be7067451fa47cf00ff450e))
* **remote:** expect GitHub's real OAuth issuer on the callback ([46bc382](https://github.com/Jubstaaa/standup-mr/commit/46bc3826b129102d6b9f8bbe014446dbd070411b))
* **remote:** give migration failures the detail to act on ([019e686](https://github.com/Jubstaaa/standup-mr/commit/019e686f3a48ef34494ba00ab613cad8f3f1c172))
* **remote:** keep the shared instances table for a rollback ([605e414](https://github.com/Jubstaaa/standup-mr/commit/605e414c0f652023c3fa1f2472a03e190a3572d8))
* **remote:** landing page with the icon at the site root ([eaa02de](https://github.com/Jubstaaa/standup-mr/commit/eaa02de69892dff8afc0c82038549d995ba6d9bd))
* **remote:** log connect page failures and say what went wrong ([623efd9](https://github.com/Jubstaaa/standup-mr/commit/623efd9131e3de5ca9f633a8e891c47c65c9fde0))
* **remote:** log schedule failures and stop cleanly between runs ([710294a](https://github.com/Jubstaaa/standup-mr/commit/710294ad9292586cea04c9c528a4c4e830eef530))
* **remote:** make migrations FK-safe and health read every table ([2027952](https://github.com/Jubstaaa/standup-mr/commit/2027952c2fd9fc4be84caf68b7125240744018e1))
* **remote:** recognize clients by exact callback URL, not whole host ([003e27b](https://github.com/Jubstaaa/standup-mr/commit/003e27b41c6f4e2f059bb4bc5fd845adb00bb03e))
* **remote:** refuse http client redirects, prefix connect cookie ([2f4d451](https://github.com/Jubstaaa/standup-mr/commit/2f4d451bf2c36c5ec2a5aa49caa09babf71eebb0))
* **remote:** scope self-hosted OAuth apps to their connection ([6140652](https://github.com/Jubstaaa/standup-mr/commit/6140652083dbd1fbc33209c46b8224499db74f61))
* **remote:** serve a landing page with the icon at the site root ([51f4e36](https://github.com/Jubstaaa/standup-mr/commit/51f4e363e942bf0268cf5cae7fa53dc3937c38bf))
* **remote:** show connect page messages from a fixed code table ([583dbb3](https://github.com/Jubstaaa/standup-mr/commit/583dbb3790f1fc6cc6c1c3d382c0edba8fc99714))
* **remote:** stream host responses and cap concurrent downloads ([f348b7d](https://github.com/Jubstaaa/standup-mr/commit/f348b7d673cd58d23f486f6a57ee9c95cfc17f08))
* **remote:** stream host responses, claim work atomically and harden sign-in ([ff353b2](https://github.com/Jubstaaa/standup-mr/commit/ff353b2872b7654f6e7e4da95a926fa2e2f58c21))
* **remote:** tell a dead login from a temporary refresh failure ([877f6d1](https://github.com/Jubstaaa/standup-mr/commit/877f6d15e9415f8a9007dcac2f50aa8b7b1ad755))
* **report:** carry provider warnings in the report instead of a callback ([a7c728b](https://github.com/Jubstaaa/standup-mr/commit/a7c728b050eea8773fb7e1a1ed9cb5db9acbde2c))
* **report:** report every active day in the gap, not just the most recent ([4fdbd1f](https://github.com/Jubstaaa/standup-mr/commit/4fdbd1f9ce229a84e6534968c2496bb802185098))
* restore the three manifests emptied by the 0.3.3 bump ([15d183e](https://github.com/Jubstaaa/standup-mr/commit/15d183eb966ecbcae43842d808d1794203b12b54))
* **skill:** pass --provider and --lang on the first fetch call ([e843972](https://github.com/Jubstaaa/standup-mr/commit/e843972632377351dae3573edabb34a491eb862f))
* **test:** correct fixture in non-ok status test to properly exercise ok-check ([61a193a](https://github.com/Jubstaaa/standup-mr/commit/61a193a52a5845f7305e5fc276d81bb4e3ac9932))
* **test:** keep the tz-specific date tests out of bun's default discovery ([5fd9d7d](https://github.com/Jubstaaa/standup-mr/commit/5fd9d7d22587d30d395a2fefd6499681d8a23843))
* time out outbound requests and harden the MCP and container boundaries ([da1d604](https://github.com/Jubstaaa/standup-mr/commit/da1d6046b6f4c3322f57045c431b26ae9d4051a9))
* time out outbound requests and harden the MCP and container boundaries ([f6a5742](https://github.com/Jubstaaa/standup-mr/commit/f6a5742123f5f5332e5327358034a94d3c6b2962))
* **trace:** suppress the command echo inside a GitHub Actions Run group ([3b3d2d4](https://github.com/Jubstaaa/standup-mr/commit/3b3d2d44f2f928b8dd496b5483af84513569ecfd))


### Reverts

* **remote:** require a token for discovery again ([78405a1](https://github.com/Jubstaaa/standup-mr/commit/78405a1f916e672385a7e68839453995054cd516))

## [1.2.0] - 2026-11-27

### Added

- **`warnings` on the report.** The JSON from `standup fetch` and the
  `get_standup_data` tool carries `warnings: string[]`: things the report could
  not see, such as an empty or private GitHub events feed. The CLI also prints
  each one to stderr as `Warning: …`. Providers can supply them through an
  optional `warnings()` method.

### Changed

- **Long job logs keep their last 2 MiB** and start with
  `[log truncated to its last 2 MiB]`, instead of being read whole.
- **A JSON answer over 8 MiB is refused** with an error naming the API path,
  instead of being buffered whole.
- **A body that is not JSON is named as such**: "answered <path> with something
  that is not JSON (content-type …)", where it used to read as "Could not reach
  <host>".
- **GitLab events and merge requests are dated on your local wall clock**, as
  GitHub's already were. An event near midnight can move to the neighbouring
  day.
- **A `gh` or `glab` that times out or crashes raises a configuration error**
  naming the CLI, instead of reading as "no token".
- Per-item API requests (diagnoses, merge request details) run at most four at
  a time.
- **Hosted server: only a refused login asks you to reconnect.** A refresh the
  host answers with `invalid_grant` asks for a reconnect; a network or
  database error says to try again in a few minutes; a rejected sign-in app
  (`invalid_client`, `unauthorized_client`) says the operator has to fix it.
  A renewal that cannot be saved after the old refresh token was spent asks
  for a reconnect instead of being reported as temporary.
- **Hosted server: long job logs keep their tail** instead of failing past
  10 MiB. Host responses are streamed, and at most four bodies download at
  once across the whole server.
- **Hosted server: scheduled digests say what they could not read.** A run
  that reads some accounts but not all posts what it read plus a fixed line
  for each account that failed, and is recorded as a warning. A run missed by
  more than the catch-up limit is recorded as the schedule's last error
  instead of being skipped silently.
- **Hosted server: connect page messages come from a fixed table of codes.**
  The host's own `error_description` is no longer shown, and a failed sign-in
  no longer looks like a cancel.

### Fixed

- **A red merge request is never dropped from `blockers`.** When its failure
  cannot be diagnosed, it is still listed with job `unknown` and the reason,
  such as `job log unavailable: HTTP 410` or `no failed job found …`.
- Provider warnings now reach MCP callers, not only the CLI's stderr.
- **Hosted server: two servers overlapping during a deploy cannot post the same
  digest or spend the same refresh token twice.** Schedule runs and token
  refreshes are claimed in the database first (schema migrations 3 and 4 add
  `schedules.last_warning` and `accounts.refresh_claimed_until`; both are
  additive, so a rollback to the previous image keeps working).

### Security

- **Webhook kind inference is an allow-list.** A URL is recognised only when it
  is https, has no credentials or custom port, and starts with a known webhook
  path on hooks.slack.com, chat.googleapis.com or discord.com. A URL that was
  inferred before (http, a custom port, another path) now needs `kind` passed
  explicitly. Webhook redirects are no longer followed.
- **Mentions in a posted note cannot ping anyone.** Discord posts set
  `allowed_mentions: { parse: [] }`, Slack gets `&`, `<` and `>` escaped, and
  Google Chat gets a word joiner after each `<`, so `<!channel>` or
  `<users/all>` in a merge request title stays text.
- **Hosted server: a self-hosted OAuth application belongs to the connection
  that registered it.** It used to be shared by everyone signing in to that
  host, so anyone could register and lock it, and whoever held its secret could
  collect colleagues' tokens. Existing applications stay with the connections
  that already signed in through them; register your own on your next
  connect.
- **Hosted server: dynamic client registration refuses plain `http` redirect
  URIs** other than loopback, and script schemes. A client that registered
  one has to register again over https.
- **Hosted server: the connect cookie is `__Host-`-prefixed**, so a sibling
  subdomain cannot plant one. A connect flow in progress during the deploy
  starts over once.
- **Hosted server: clients are recognised by their exact callback URL**, not by
  host. A custom GPT on chatgpt.com no longer borrows the ChatGPT name on the
  consent page, and the openai.com and cursor.com host entries are gone.
- **Hosted server: every outbound response has a size and time bound.** The
  OAuth token exchange refuses an answer over 10 MiB, and every request has a
  30-second total deadline next to its idle timeout.
- npm releases carry provenance (`npm audit signatures` verifies them) and are
  published through npm trusted publishing, only from tags on `main`, from a
  tarball packed in a job that holds no publishing credential. The release
  workflow uses no npm token; the old token is retired after the first trusted
  publish.

### Dependencies

- `p-map` is a new runtime dependency, used to cap concurrent API requests.

## [1.1.3] - 2026-11-20

### Changed

- **Node 22 or newer is required** (`engines.node` was `>=20`; Node 20 is past
  end of life).
- **The hosted server asks for sign-in again before anything else.** With
  discovery open, claude.ai detected the server as needing no sign-in and
  skipped OAuth, so new connectors could not call any tool. `initialize`,
  `tools/list` and `prompts/list` need a token again, as before 1.1.2.

### Fixed

- **A host that never answers no longer hangs the CLI or the local MCP
  server.** Every GitHub, GitLab and webhook request gives up after 30
  seconds; server errors are still retried twice.
- **The MCP `host` argument must be a bare host** (`gitlab.example.com`,
  optionally with a port). A scheme, path, credentials, query or fragment is
  refused before any request is made.

### Security

- The hosted server's container runs with a read-only root filesystem, no
  Linux capabilities, `no-new-privileges` and a process cap, from a base image
  pinned by digest.

## [1.1.2] - 2026-11-13

### Changed

- **The hosted server shows what it does before sign-in.** `initialize`,
  `tools/list` and `prompts/list` answer without a token, so directories and
  agents can see the tools before anyone connects. Tool calls and prompts still
  need sign-in, and a bad token is still refused.
- `server.json` carries a title and the hosted server's website.

## [1.1.1] - 2026-10-13

### Fixed

- **The env token is now bound to its host.** `GITHUB_TOKEN` / `GITLAB_TOKEN`
  was returned for any host, so in the stdio MCP server a tool call with a
  made-up host could send your token to it. The env token is now used only for
  `GITHUB_HOST` / `GITLAB_HOST` (default github.com / gitlab.com); any other
  host falls through to a host your CLI is logged into, or errors. Reported as
  MTC-SRC-002.

## [1.1.0] - 2026-10-12

### Added

- **A compact chat digest for scheduled posts.** Scheduled and test posts now
  send `toChatDigest` instead of the full Markdown report: one line per piece
  of work from the last active day (repeated pushes collapsed, merges marked,
  branch-deletion and merge-commit noise dropped), ready MRs grouped by
  project, the reason each blocked MR is stuck, and a one-line count of
  drafts, stale MRs and waiting reviews. The CLI's `--markdown` output is
  unchanged.

- **Scheduled posting on the hosted connector.** Once a webhook is saved, the
  connect page can post the digest automatically at a chosen time, time zone
  and weekdays, with one section per linked account, and send a test right
  away. A run missed by more than 30 minutes while the server was down is
  skipped rather than posted late.

- **A `standup` prompt.** Clients that show MCP prompts offer it as a one-click
  command — `/standup` in Claude Code — that writes the note, optionally for a
  named account.

- **Gemini CLI extension.** `gemini extensions install
  https://github.com/Jubstaaa/standup-mr` adds the hosted connector to Gemini
  CLI, with a context file that tells it how to use the tools.
- The README shows how to add the hosted connector to Claude Code, Cursor,
  VS Code, Gemini CLI, Codex CLI and ChatGPT, with one-click install buttons
  for Cursor and VS Code.

## [1.0.1] - 2026-10-12

### Fixed

- GitLab merge requests take their pipeline from `head_pipeline`, the one
  GitLab shows on the MR. The `/pipelines` list is not ordered newest first,
  so a merge request could be reported blocked by a stale red pipeline from an
  earlier commit, and the current failure's log was never read.
- Error lines from GitLab's timestamped job logs no longer start with the
  stream marker (`01O`, `00E+`) that follows each timestamp.

### Added

- Every MCP tool declares a human-readable `title`, which clients show in
  their tool lists and permission prompts.

## [1.0.0] - 2026-10-12

First stable release. From here on the CLI commands and flags, the JSON that
`fetch` and `get_standup_data` return, the MCP tool names and arguments, and
the environment variables follow semantic versioning: anything that would
break an existing setup waits for 2.0.

### Added

- **Remote MCP server for claude.ai.** Add
  `https://standup.ilkerbalcilar.com/mcp` as a custom connector, sign in with
  GitHub or gitlab.com — or paste a token for a self-hosted host — and use
  standup-mr from claude.ai on the web and on mobile, with no environment
  variables. One connector can hold several accounts and an optional chat
  webhook. The server lives in `remote/` and is not part of the npm package.
- **Sign in to your company's GitLab or GitHub Enterprise.** On the connect
  page, type the host: if someone there already set up sign-in, use it;
  otherwise register an OAuth application once, following the exact redirect
  URI and scopes the page shows, and everyone at that host can sign in from
  then on.
- `server.json` lists the remote endpoint, so registries show both the npm
  package and the hosted server.
- Both servers declare the project icon in `serverInfo.icons`.

### Fixed

- GitLab requests send the token as `Authorization: Bearer` instead of
  `PRIVATE-TOKEN`. Personal access tokens work either way, but OAuth tokens —
  from `glab`'s browser login or from the remote server's sign-in — were
  rejected with 401.

## [0.7.0] - 2026-10-10

### Added

- **Tool annotations.** Every MCP tool now declares `readOnlyHint`,
  `destructiveHint`, `idempotentHint` and `openWorldHint`, so a host can tell
  the read-only `get_standup_data` and `get_note_instructions` apart from
  `post_standup_note`, which sends a message other people will see, and warn
  before invoking it.

### Changed

- The MCP server registers its tools with `registerTool`, which needs
  `@modelcontextprotocol/sdk` 1.30.0 or later.

## [0.6.1] - 2026-09-02

### Fixed

- A note posted to Google Chat or Slack arrived with its formatting showing:
  `**bold**` as literal asterisks, `## Dün` as a literal heading marker.
  Neither renders standard Markdown — both use a single asterisk for bold and
  have no headings — while the note is Markdown throughout. Bold is now
  converted and headings become bold lines for those two. Discord speaks
  Markdown natively and is sent untouched, and fenced blocks pass through
  verbatim so a code sample keeps its asterisks.

## [0.6.0] - 2026-09-02

### Added

- **Google Chat webhooks.** `--google-chat URL` on the CLI, `kind:
  "google-chat"` in `post_standup_note`, and `chat.googleapis.com` added to
  host inference so neither is usually needed. Google Chat takes the same
  `{"text"}` body as Slack, so this was only ever a naming gap — but telling
  someone to pass `--slack` for a Google Chat webhook is a hack, not a
  feature.

  Anything else that accepts a Slack-shaped body — Mattermost, Rocket.Chat, an
  n8n or Zapier endpoint — already works by passing the slack kind.

### Changed

- `standup post` builds its flags and its error message from the list of
  implemented channels instead of a hand-written pair, so adding a channel is
  one map entry. The MCP tool's `kind` enum is now tested against that same
  list: a channel can no longer reach the CLI and quietly miss MCP.

## [0.5.0] - 2026-09-02

### Added

- **`post_standup_note`** — posts a finished note to a Slack or Discord
  webhook, so an MCP client can deliver the note it just wrote instead of
  handing it back as text. The webhook URL comes from `STANDUP_WEBHOOK_URL`
  and is never a tool argument: anyone holding that URL can post to the
  channel, which makes it a credential. The payload shape is inferred from the
  URL host, so `kind` is only needed when a proxy hides it. A missing URL, an
  unrecognisable host, or a webhook that rejects the message is reported as an
  error — a note is never announced as sent when it was not — and the error
  text never repeats the URL.
- **`get_note_instructions`** — returns the note-writing rules the Claude Code
  skill carries, so a non-Claude assistant can write the note the same way
  instead of inventing a format. Same content as `standup instructions`.

Both were already in the CLI. Only the MCP server was missing them.

## [0.4.1] - 2026-09-02

### Changed

- `get_standup_data` documents itself properly. The description now gives the
  shape of the object it returns, says the tool is a snapshot rather than a
  search API and what that rules out, and spells out failure behaviour: a
  rejected token, a refused resource or a rate limit surfaces the host's own
  message after two retries on transient errors, and a blocker whose
  diagnosis could not be fetched still comes back with `job: "unknown"`. The
  parameter descriptions gained the interactions the schema cannot express —
  `host` is required for GitLab and optional for GitHub, a recognisable host
  settles `provider` on its own, and `lang` relabels dates without
  translating anything.

## [0.4.0] - 2026-09-01

### Added

- **The MCP tool takes arguments.** `get_standup_data` exposed an empty input
  schema, so an MCP client could not pick a provider, point at a self-hosted
  host, or ask for Turkish date labels — all of which the CLI has always
  allowed. `provider` (`github` / `gitlab`), `host` and `lang` (`en` / `tr`)
  are now declared options, each with a description. The two enums replace
  free strings, so an unsupported language is rejected instead of silently
  falling back to English.

  No token argument, deliberately: credentials come from the environment or a
  logged-in `gh` / `glab` session, and a tool argument would end up in the
  transcript.

### Changed

- `zod` is a direct dependency rather than one borrowed from the MCP SDK's
  dependency tree.

## [0.3.3] - 2026-09-01

### Fixed

- The MCP server announced itself as version 0.3.0 in the `initialize`
  handshake while the package was already 0.3.2, so every client listed a
  version that had not shipped for two releases. The version is now read from
  `package.json` at runtime and cannot drift again — the handshake test
  asserts the two match.

### Added

- `glama.json` and a Glama score badge in the README.

## [0.3.2] - 2026-09-01

Metadata only — no functional change, and nothing to do if you are already on
0.3.1.

### Added

- A project icon (`assets/`), referenced from `server.json` so the MCP
  Registry and directories can show it. SVG plus 512x512 and 400x400 PNGs.

### Fixed

- The release workflow no longer fails when the version being tagged is
  already on npm; the publish step checks first and exits cleanly.

## [0.3.1] - 2026-09-01

### Fixed

- One flaky sub-request no longer costs the whole note. A run fans out to
  several requests per merge request — pull detail, check runs, reviews, and
  for a red pipeline the run, the job and its log — and any one of them
  returning a 502 aborted the entire standup. Server errors (5xx) and dropped
  connections are now retried twice with a short backoff before giving up. When
  the retries run out the error is raised exactly as before: nothing is
  swallowed. A rejected token (401), a refused resource (403), a rate limit
  (429) and a missing resource (404) are not retried, because retrying them is
  never the right answer.
- A blocker whose diagnosis could not be fetched is now reported as a blocker
  with `job: "unknown"` and an error line reading
  `diagnosis unavailable: <reason>`, instead of failing the run. The merge
  request is genuinely blocked either way, and the log fetch already degraded
  this way; the metadata calls around it now match. **A 401 is never degraded**
  — a revoked or invalid token still fails loudly, which is the whole reason
  these calls throw in the first place.

### Added

- `mcpName` in `package.json`, for publication to the official MCP Registry.

## [0.3.0] - 2026-09-01

### Added

- `standup mcp` — starts the stdio MCP server directly from the CLI, so
  `npx -y standup-mr mcp` works without a local clone.
- `standup instructions` — prints the note-writing playbook (the standup
  skill body, minus its YAML frontmatter) to stdout, for teaching a
  non-Claude assistant the same rules, e.g.
  `npx standup-mr instructions >> AGENTS.md`.
- README section for using the MCP server from Cursor, Codex, or another
  assistant.

### Fixed

- The skill wrote the note in English even when the user was speaking Turkish.
  The language rule was buried as a clause inside a sentence about section
  structure, and `fetch` was called with no `--lang`, so every date label in
  the JSON came back English and outweighed it. The rule is now a standalone,
  unmissable line, and the skill passes `--lang` to match the user's language
  so the payload reinforces the note instead of fighting it.
- On a machine where both `gh` and `glab` are authenticated, every run failed
  once before succeeding: the skill called `fetch` with no `--provider`, hit
  the "both authenticated" error, then retried with the flag. The skill now
  passes `--provider` on the first call whenever it's known, and only asks the
  user (instead of guessing) when it genuinely isn't.

Nothing breaking. `@modelcontextprotocol/sdk` moves from a dev dependency to
a regular dependency, since the CLI can now start the MCP server itself; the
CLI's `fetch`/`post`/`instructions` path still pulls nothing.

## [0.2.1] - 2026-08-31

### Fixed

- A pull request whose CI timed out was reported as ready to merge. GitHub
  reports a timed-out job with the conclusion `cancelled`, not `timed_out`, so
  it normalised to a `canceled` pipeline — and a canceled pipeline was treated
  as a green light. A canceled pipeline now blocks, on both providers: GitLab's
  `canceled` status took the same path.
- Every error line in a GitHub blocker was reported twice. GitHub Actions echoes
  a step's script inside a `##[group]Run …` block before running it, and those
  echoed lines matched the error patterns. The body of a `Run` group is now
  suppressed; other groups are still scanned, since they carry real output.

Both were found by testing 0.2.0 against the real GitHub Actions API — neither
was reachable from the test fixtures.

## [0.2.0] - 2026-08-31

GitHub joins GitLab as a first-class provider, and the previous-day report
stops throwing work away. Both changes break existing shapes — read the
migration notes before upgrading.

### Added

- **GitHub provider.** Pull requests, review requests, activity events, and
  blockers, on `github.com` and on GitHub Enterprise (`/api/v3`). When CI is
  red the failed Actions job's log is opened and its error lines reported, with
  a fall back to a non-Actions check run's summary.
- **Provider selection.** `--provider github` / `--provider gitlab`, the
  `STANDUP_PROVIDER` environment variable, host-name recognition, and a fall
  back to whichever of `gh` / `glab` is logged in. Ambiguity fails with a clear
  error rather than a guess.
- `provider` on the report and on every merge request, review, and blocker, so
  a consumer can pick the right vocabulary (`!123` vs `#123`).

### Changed

- **BREAKING — JSON output: `previous` and `previousEvents` are gone,**
  replaced by `previousDays[]`. Each entry carries `date`, `label`, `gapDays`,
  and its own `events`. The old single-day shape reported only the most recent
  active day, so a Saturday with any activity at all silently discarded the
  whole of Friday's work — which is exactly the day a Monday standup is about.
  Anyone piping `standup fetch | jq .previous` now gets `null` with no error;
  read `.previousDays` instead, and write up every entry.
- **BREAKING — library API:**
  - `Provider.getReviews(identity, today)` takes an `Identity` object where it
    previously took a numeric user id. GitHub searches by login, GitLab by
    numeric id, so the contract has to carry both.
  - `MergeRequest`, `Review` and `Blocker` each gained a **required**
    `provider` field.
  - `getJson` now **throws** an `ApiError` on an authentication or rate-limit
    failure where it previously returned `null`. `null` is reserved for exactly
    one case: a 404. Previously an invalid token produced an empty standup note
    that looked like a quiet day.
- **BREAKING — MCP:** `CollectOptions.provider` changed meaning. It is now a
  provider *name* (`'github'` / `'gitlab'`); the injection point for a
  `Provider` instance is the new `CollectOptions.providerImpl`.
- The `standup` skill (`skills/standup/SKILL.md`) changed incompatibly with
  0.1.x: it reads `previousDays` and carries provider-specific vocabulary
  rules. Run `/plugin marketplace update standup-mr` after upgrading.

### Fixed

- A red pipeline whose Actions run or job **timed out** (or hit
  `startup_failure` / `action_required`) now reaches the job log instead of
  degrading silently to the check-run summary.
- An Actions blocker with no error lines no longer suppresses the check-run
  fallback that held the real reason.
- GitHub's **secondary** rate limit (403 with `retry-after` and a non-zero
  remaining count) is reported as a rate limit with the retry delay, not as a
  missing-permissions error.
- An ambient `GITHUB_TOKEN` — exported by dotfiles and CI everywhere — no
  longer hard-errors a working GitLab setup. When both environment pairs are
  present, the pair that names a `*_HOST` wins.
- `getEvents` stops paging at GitHub's documented ~300-event feed cap instead
  of requesting a page beyond it.
- An unreachable job log degrades to "no error lines" rather than failing the
  whole run.

## [0.1.2] - 2026-08-28

- Initial published line: GitLab merge requests, buckets, review queue, and
  failed-pipeline diagnosis from the job trace. CLI, MCP server, and Claude
  Code skill.

[0.2.0]: https://github.com/Jubstaaa/standup-mr/releases/tag/v0.2.0
[0.1.2]: https://github.com/Jubstaaa/standup-mr/releases/tag/v0.1.2
