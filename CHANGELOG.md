# Changelog

## [0.1.17](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.16...argocd-axi-v0.1.17) (2026-12-29)


### Features

* improve Argo CD skill onboarding ([#65](https://github.com/Dematom1/argocd-axi/issues/65)) ([89764e9](https://github.com/Dematom1/argocd-axi/commit/89764e9db732800f9c46fe2323758e92f5f3c07d))


### Bug Fixes

* **apps:** preview only the sync windows that apply to the app ([b51c513](https://github.com/Dematom1/argocd-axi/commit/b51c5133b1f8597c7271121c3539894252932e3e))
* **ci:** use the newest run of each release check ([0acb4bc](https://github.com/Dematom1/argocd-axi/commit/0acb4bc289af14d3caa855f93de16511f889191b))

## [0.1.16](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.15...argocd-axi-v0.1.16) (2026-11-11)


### Bug Fixes

* **apps:** allow resource actions with native RBAC ([#63](https://github.com/Dematom1/argocd-axi/issues/63)) ([2a92a17](https://github.com/Dematom1/argocd-axi/commit/2a92a171b2b839b9d445853c539ee9e747e50e47))

## [0.1.15](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.14...argocd-axi-v0.1.15) (2026-11-07)


### Bug Fixes

* **setup:** make repeated hook setup idempotent ([#61](https://github.com/Dematom1/argocd-axi/issues/61)) ([67ecae5](https://github.com/Dematom1/argocd-axi/commit/67ecae55664feb80ab9a952f535c6f375c2b37eb))
* **setup:** remove SessionStart hooks from alternate Claude config ([#59](https://github.com/Dematom1/argocd-axi/issues/59)) ([f6ca3e0](https://github.com/Dematom1/argocd-axi/commit/f6ca3e09c8b547eaa8f468550d91445a6b1eea5d))

## [0.1.14](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.13...argocd-axi-v0.1.14) (2026-11-04)


### Features

* add selective resource sync ([#50](https://github.com/Dematom1/argocd-axi/issues/50)) ([300703b](https://github.com/Dematom1/argocd-axi/commit/300703b65136b601b15118298b6c4a4e32b64124))
* **contributions:** adopt contribution workflow ([#58](https://github.com/Dematom1/argocd-axi/issues/58)) ([f913943](https://github.com/Dematom1/argocd-axi/commit/f9139437c7a31c88a497c9c80f5f0eb3f2d7a42c))


### Bug Fixes

* **apps:** detect prune-only drift in wait ([#52](https://github.com/Dematom1/argocd-axi/issues/52)) ([87005d3](https://github.com/Dematom1/argocd-axi/commit/87005d3d69592b0e45f1492ecc7b8210ccbad28e))
* **apps:** make waits resilient to Argo CD timing ([#53](https://github.com/Dematom1/argocd-axi/issues/53)) ([3f2f9b7](https://github.com/Dematom1/argocd-axi/commit/3f2f9b72007d2505d8437f6822894fa37a55aa5b))
* **cli:** make commands idempotent ([#54](https://github.com/Dematom1/argocd-axi/issues/54)) ([acc8a35](https://github.com/Dematom1/argocd-axi/commit/acc8a35dbdce066fc2dad694876859b05b40f376))
* **cli:** resolve bare app names in can-i ([#57](https://github.com/Dematom1/argocd-axi/issues/57)) ([43cedbf](https://github.com/Dematom1/argocd-axi/commit/43cedbf7132ecb6d62a57102324643380be03380))
* **setup:** repair hook lifecycle and context help ([#55](https://github.com/Dematom1/argocd-axi/issues/55)) ([060323f](https://github.com/Dematom1/argocd-axi/commit/060323ffc7054551ec650796a16973331271a107))

## [0.1.13](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.12...argocd-axi-v0.1.13) (2026-11-03)


### Features

* merge green release PRs weekly ([#47](https://github.com/Dematom1/argocd-axi/issues/47)) ([9240260](https://github.com/Dematom1/argocd-axi/commit/9240260f8fa15569356b98588ce771c2c6c9d7e6))


### Bug Fixes

* **apps:** print full diffs as plain lines ([#49](https://github.com/Dematom1/argocd-axi/issues/49)) ([29e92b5](https://github.com/Dematom1/argocd-axi/commit/29e92b530a2a982c841685f3d37059c3c04d85b6))

## [0.1.12](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.11...argocd-axi-v0.1.12) (2026-11-02)


### Bug Fixes

* **apps:** distinguish RBAC denials from CLI failures ([#45](https://github.com/Dematom1/argocd-axi/issues/45)) ([74c3679](https://github.com/Dematom1/argocd-axi/commit/74c3679b0fbedb8cd508b508f2533f317a2fdb0d))

## [0.1.11](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.10...argocd-axi-v0.1.11) (2026-11-02)


### Bug Fixes

* **argocd:** enforce subprocess deadlines ([#43](https://github.com/Dematom1/argocd-axi/issues/43)) ([e7fa594](https://github.com/Dematom1/argocd-axi/commit/e7fa594f3faf63c041b38217015653a09b7fc81e))

## [0.1.10](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.9...argocd-axi-v0.1.10) (2026-11-02)


### Features

* **apps:** make sync submission asynchronous ([#42](https://github.com/Dematom1/argocd-axi/issues/42)) ([98685ac](https://github.com/Dematom1/argocd-axi/commit/98685acb83922292ba367836b2b42d3ba6d4813d))


### Bug Fixes

* **argocd:** support dedicated token credentials ([#40](https://github.com/Dematom1/argocd-axi/issues/40)) ([bc094c3](https://github.com/Dematom1/argocd-axi/commit/bc094c35f579504fc714f78d1d7942b590157b30))

## [0.1.9](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.8...argocd-axi-v0.1.9) (2026-11-02)


### Features

* **apps:** use a consistent four-column default ([#37](https://github.com/Dematom1/argocd-axi/issues/37)) ([0e02a8b](https://github.com/Dematom1/argocd-axi/commit/0e02a8b0fdb5b0108915685e876fd7b556a24326))


### Bug Fixes

* **setup:** report hook installation failures truthfully ([#39](https://github.com/Dematom1/argocd-axi/issues/39)) ([477d076](https://github.com/Dematom1/argocd-axi/commit/477d076e0cf43e1978e934cf718ce3a87e6af2d3))

## [0.1.8](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.7...argocd-axi-v0.1.8) (2026-11-01)


### Bug Fixes

* default writes to the sole writable context ([#34](https://github.com/Dematom1/argocd-axi/issues/34)) ([6acfd6c](https://github.com/Dematom1/argocd-axi/commit/6acfd6c27f34947cf258b8ecb75a72ef94cd4861))

## [0.1.7](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.6...argocd-axi-v0.1.7) (2026-10-31)


### Features

* **context:** add session-end memory ([#31](https://github.com/Dematom1/argocd-axi/issues/31)) ([ae40baf](https://github.com/Dematom1/argocd-axi/commit/ae40bafb10af3988cd8ee95a004e078f568c7a4b))

## [0.1.6](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.5...argocd-axi-v0.1.6) (2026-10-31)


### Features

* **apps:** add resource actions and automated sync writes ([#29](https://github.com/Dematom1/argocd-axi/issues/29)) ([3558dc5](https://github.com/Dematom1/argocd-axi/commit/3558dc5c738f12cc36a9f5b4788512a21189cfea))
* **ctx:** add interactive writable context selection ([#28](https://github.com/Dematom1/argocd-axi/issues/28)) ([f5ddbe4](https://github.com/Dematom1/argocd-axi/commit/f5ddbe448b7b688f92193f0ddaaf9c0cb5f46463))

## [0.1.5](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.4...argocd-axi-v0.1.5) (2026-10-31)


### Features

* **apps:** add confirmed rollback, refresh, and operation termination ([#24](https://github.com/Dematom1/argocd-axi/issues/24)) ([2a7da15](https://github.com/Dematom1/argocd-axi/commit/2a7da15c27082a8e7bb2dbb00d5da289879ed131))
* **ctx:** add interactive writable-context management ([#26](https://github.com/Dematom1/argocd-axi/issues/26)) ([2ca00b1](https://github.com/Dematom1/argocd-axi/commit/2ca00b118e095cd75df184ea5dbc3160a6ab03e1))


### Bug Fixes

* **cli:** encode all stdout as TOON ([#27](https://github.com/Dematom1/argocd-axi/issues/27)) ([0204c7a](https://github.com/Dematom1/argocd-axi/commit/0204c7afe89c41eb851a8df19ff7dcf351055ec5))

## [0.1.4](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.3...argocd-axi-v0.1.4) (2026-10-31)


### Features

* add bounded recovery previews to Argo CD app output ([#18](https://github.com/Dematom1/argocd-axi/issues/18)) ([0a903fb](https://github.com/Dematom1/argocd-axi/commit/0a903fbfcb89ffa6523ccc2bc59ab0b83fc731a1))
* **apps:** add confirmed single-application sync ([#20](https://github.com/Dematom1/argocd-axi/issues/20)) ([41aa887](https://github.com/Dematom1/argocd-axi/commit/41aa887b1b3c4ce9cb8b380353820dc6211ba974))
* **auth:** add Argo CD authentication setup guide ([#19](https://github.com/Dematom1/argocd-axi/issues/19)) ([5978b12](https://github.com/Dematom1/argocd-axi/commit/5978b12e6a9327b83054fd60693e9ad7a56ac23b))


### Bug Fixes

* emit decodable TOON help lists ([#21](https://github.com/Dematom1/argocd-axi/issues/21)) ([eb93495](https://github.com/Dematom1/argocd-axi/commit/eb934957ec71baaf7329242786a42bddb5d16bbf))
* restrict release bot exemptions to same-repository PRs ([#23](https://github.com/Dematom1/argocd-axi/issues/23)) ([5f837ce](https://github.com/Dematom1/argocd-axi/commit/5f837ce404cb71464c2fa9015212bfb63197a2d1))

## [0.1.3](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.2...argocd-axi-v0.1.3) (2026-10-30)


### Bug Fixes

* exempt release app pull requests from generated-file guard ([#17](https://github.com/Dematom1/argocd-axi/issues/17)) ([e0eaea2](https://github.com/Dematom1/argocd-axi/commit/e0eaea29f727d75edba36468cb71dce9ff151774))
* trigger CI on release PRs with a GitHub App token ([#14](https://github.com/Dematom1/argocd-axi/issues/14)) ([dda4017](https://github.com/Dematom1/argocd-axi/commit/dda4017bf7a951cd47e8f3b52dedb38c3e7f026e))

## [0.1.2](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.1...argocd-axi-v0.1.2) (2026-10-30)


### Bug Fixes

* validate scoped release tags ([#12](https://github.com/Dematom1/argocd-axi/issues/12)) ([7995245](https://github.com/Dematom1/argocd-axi/commit/7995245ba9421ae66f72d55152953d2f6e1de93a))

## [0.1.1](https://github.com/Dematom1/argocd-axi/compare/argocd-axi-v0.1.0...argocd-axi-v0.1.1) (2026-10-30)


### Features

* add read-only argocd-axi v1 CLI for agents ([#1](https://github.com/Dematom1/argocd-axi/issues/1)) ([d44b50d](https://github.com/Dematom1/argocd-axi/commit/d44b50dde34269d3836db143729b1d65885e359d))
* automate staged npm releases with release-please ([#8](https://github.com/Dematom1/argocd-axi/issues/8)) ([91a146b](https://github.com/Dematom1/argocd-axi/commit/91a146bce19e0b038471912ef8e8af0ee6facd07))


### Bug Fixes

* encode text output as valid TOON ([#9](https://github.com/Dematom1/argocd-axi/issues/9)) ([635e10f](https://github.com/Dematom1/argocd-axi/commit/635e10f096c493ee28d2bf17119178d93848fa08))
* resolve npm audit findings and require Node 22.12 ([#5](https://github.com/Dematom1/argocd-axi/issues/5)) ([9ee6e0f](https://github.com/Dematom1/argocd-axi/commit/9ee6e0f3665841c2f8c293f665de35d13e00ba66))
