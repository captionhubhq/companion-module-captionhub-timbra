# companion-module-captionhub-timbra

A [Bitfocus Companion](https://bitfocus.io/companion) module for CaptionHub Timbra live captioning. See [HELP.md](./companion/HELP.md) for what it does, the [knowledgebase article](https://support.captionhub.com/timbra/anHrwmAnQCHCsf4DjG5uGX/control-timbra-with-bitfocus-companion-beta/9dLAQ2PKcBMCviP7mPVzpM) for how to set it up, and [LICENSE](./LICENSE).

It needs Companion 4.3 or later.

## Development

```sh
corepack yarn install
corepack yarn dev       # recompile on change; point Companion's developer modules folder here
corepack yarn package   # build pkg/captionhub-timbra-<version>.tgz to import into Companion
```
