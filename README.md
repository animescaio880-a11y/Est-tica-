# Estática

Estática é um projeto em desenvolvimento criado por Caio Patrício.

É um jogo 3D de exploração e sobrevivência em mundo aberto, feito para o navegador do celular: o Planalto de Ferraz ficou sem sinal, e você dirige uma caminhonete 4x4 para religar as repetidoras. Modelos, texturas e sons são gerados por código.

![Capturas do jogo](docs/capturas.jpg)

## Objetivo

Criar um projeto de alta qualidade com arquitetura organizada, documentação clara e desenvolvimento profissional.

## Estrutura

- `src/` → código-fonte do jogo (`index.html`, `css/`, `js/`)
- `tests/` → testes de lógica
- `scripts/` → testes no navegador e montagem do APK para Android
- `docs/` → documentação

Não há pasta `assets/`: as imagens, sons e modelos são criados pelo próprio jogo.

## Rodar no computador

```
npm start
```

Depois abra http://localhost:8000. O Three.js e as fontes vêm da internet nesse modo.

## Testes

```
npm ci
npm test
```

Os testes no navegador (`node scripts/e2e.mjs`, `e2e-r3.mjs` e `e2e-gfx.mjs`) precisam do Playwright: `npm i -D playwright` e `npx playwright install chromium`.

## APK para Android

Em um Ubuntu com JDK, Pillow, `aapt`, `zipalign`, `apksigner`, `dalvik-exchange` e `android-sdk-platform-23`:

```
npm ci
python3 scripts/apk/build.py
```

O arquivo sai em `build/ESTATICA.apk` e funciona sem internet.

## Status

🚧 Em desenvolvimento. Falta medir a fluidez num celular de verdade.
