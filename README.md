# Lâmina do Umbral — Fase 3 (Core + PBR + Céu, IBL, Sombras e Neblina)

RPG de ação em 3ª pessoa, no navegador, com Three.js + Vite + TypeScript modular.
**Fase 1** entregou loop, controles, física/colisões, câmera, combate base, HUD e
blockout da cidade em ruínas + arena espiritual. **Fase 2** trocou a paleta
chapada por materiais PBR 100% procedurais. **Fase 3** (esta entrega) adiciona
**ACESFilmicToneMapping + exposição**, **céu procedural** com nuvens de tempestade,
estrelas e relâmpagos, **IBL via PMREM** (o próprio céu + cartões de luz coloridos),
**sombras suaves** com bias ajustável e **neblina exponencial (FogExp2)** azul-violeta.

> **Ainda sem pós-processamento** (SSAO/bloom/AA), chuva/partículas, poças
> reflexivas, volumetria ou SSS — isso pertence às Fases 4–5. Os FX de combate
> seguem sendo formas aditivas simples.

## Rodar

```bash
cd ~/dev/ativos/umbral-blade
npm install
npm run dev          # http://localhost:5179
# produção
npm run build && npm run preview
```

Requer teclado + mouse (pointer lock). A captura de mouse só ocorre após clicar
em **Entrar na cidade** (ou pressionar Enter/Espaço).

## Controles

| Ação | Tecla |
| --- | --- |
| Mover | `W A S D` / setas |
| Correr | `Shift` (consome stamina) |
| Esquivar (i-frames + giro) | `Espaço` |
| Corte (combo de 3, com soft-lock) | Botão esquerdo |
| Talho pesado | Botão direito |
| Corte Espiritual (AoE, custa 30 de espírito) | `Q` |
| Atravessar / retornar pelo portal | `E` |
| Renascer | `R` (na tela de morte) |
| Painel de ajustes ao vivo (recolhido) | `H` |
| Travar o mouse novamente | Clique no canvas |

Combate: cada corte tem windup → janela ativa → recovery; cliques durante o golpe
entram num buffer e emendam o próximo corte (até 3). `Espaço` cancela o recovery.
O Corte Espiritual dá poise (invulnerável até a explosão). Golpes pesados e cada
3º acerto causam stagger no inimigo.

## Mobile (toque)

Detecção automática por `(pointer: coarse)` (celular/tablet). Nada muda no desktop.

- **Joystick dinâmico** na metade esquerda inferior: o anel aparece onde o dedo
  toca (anel tracejado "MOVER" indica a área quando parado). Zona morta de 14%.
- **Câmera**: arrastar com o dedo em qualquer área fora do joystick/botões.
- **Botões** (direita): `CORTE` (combo, maior), `TALHO` (pesado), `ESQUIVA`,
  `ESPÍRITO` (apaga sem espírito/em recarga), `PORTAL` (acende quando perto do
  portal) e `CORRER` (alterna corrida, à esquerda).
- **Preset de performance**: pixel ratio máx. 1,25, shadow map 1024², raio de
  sombra 17 m, sem `backdrop-filter`; materiais e luzes iguais ao desktop.
- **Câmera em retrato**: ombro reduzido em ~45% e distância +16% para o herói não
  ficar espremido; lógica de colisão idêntica.
- **HUD compacta**: vida/espírito/stamina no topo esquerdo, sem cartão de
  habilidade (o botão já mostra o estado), sem dicas de teclado; HUD e controles
  ficam ocultos enquanto o overlay inicial está aberto.
- **Retrato e paisagem**: layout se reorganiza; overlay com rolagem em telas
  curtas; `env(safe-area-inset-*)` aplicado em notch/home indicator.
- **Renascer**: botão "Renascer" na tela de morte (além da tecla R).
- Sem pointer lock no toque; taps em botões não disparam eventos de mouse
  sintéticos (evita corte fantasma). O painel lil-gui (`H`) permanece desktop-only.

## Publicar na rede interna

```bash
npm run build
npm run preview        # Vite preview em 0.0.0.0:5179 (build de produção)
```

O servidor escuta em todas as interfaces: acesse `http://<IP-da-máquina>:5179`
no celular/PC da mesma rede (ou pelo IP Tailscale, se estiver no tailnet).
`npm run dev` também aceita `--host` e serve em `0.0.0.0:5179`.

## FASE 3 — Iluminação, céu e sombras

- **Pipeline de cor:** `renderer.outputColorSpace = SRGBColorSpace`,
  `ACESFilmicToneMapping` e `toneMappingExposure` (1,22) ajustável ao vivo.
  Texturas de albedo seguem em sRGB; normais/ORM em espaço linear.
- **Céu procedural (`SkyDome.ts`):** domo invertido com shader GLSL próprio —
  gradiente índigo→violeta, nuvens de tempestade em FBM com domain warping
  (núcleo escuro + borda iluminada, deriva lenta), brilho ciano/magenta no
  horizonte, estrelas nas brechas e **relâmpagos** eventuais (clarão duplo,
  sem som). Inclui os chunks de tonemapping/colorspace, então recebe ACES no
  canvas e sai linear quando renderizado para o PMREM.
- **IBL via PMREMGenerator:** `fromScene` de uma cena só com o céu + 5 cartões
  HDR ciano/magenta/âmbar no horizonte → `scene.environment` (o mesmo céu que se
  vê é o que reflete nos metais e no asfalto molhado). `scene.environmentIntensity`
  ajustável (1,1). Geração leva ~36–80 ms.
- **Luzes:** direcional principal fria (2048² desktop / 1024² mobile) com
  sombras suaves acompanhando o jogador (frustum ±21 m), `HemisphereLight` de
  preenchimento, rim magenta mais contido e luz pontual da arena.
  *Nota de versão:* no Three r188 `PCFSoftShadowMap` foi removido e fundido no
  `PCFShadowMap`, que agora usa disco de Vogel + `shadow.radius` (2,5) — é o PCF
  suave moderno equivalente. `bias = -0,0004` e `normalBias = 0,05` (ajustáveis).
- **Neblina:** `FogExp2` cor `#1c2646`, densidade 0,011 (0–0,03 no painel);
  o domo do céu e os materiais aditivos de FX ficam fora da neblina (`fog:false`)
  para não lavar o brilho.
- **Painel H → Céu e atmosfera:** exposição, IBL/ambiente, densidade e cor da
  neblina, cobertura e velocidade das nuvens, brilho do horizonte, estrelas,
  relâmpagos e resetar. Em Iluminação: intensidades, raio/bias/normal bias do
  shadow map e ligar/desligar sombras.

## FASE 2 — Materiais PBR procedurais

Nada é baixado: as texturas nascem de `src/materials/noise.ts` +
`TextureFactory.ts` + `TextureSets.ts` no carregamento do módulo (~1,3 s no
desktop) e ficam em `DataTexture`s com mipmaps e anisotropia 8.

- **Conjuntos (13):** asfalto, calçada (placas de 1 m), tijolo, concreto, reboco,
  pedra (arena/portal), piso da arena, metal (aço + ferrugem), tecido, armadura,
  vidro (poeira/marcas de chuva), pintura automotiva e uma máscara de janela
  (caixilho, travessa, persianas e silhuetas) usada como `map` + `emissiveMap`.
- **Pipeline por texel:** uma varredura gera albedo, altura, rugosidade e
  metalicidade; o normal map vem de diferenças centrais com wrap; ORM é
  empacotado em R=1, G=roughness, B=metalness (padrão glTF). Noise com período
  inteiro → texturas tileable sem costura.
- **PBR de verdade:** `MeshStandardMaterial` para o grosso do cenário e
  `MeshPhysicalMaterial` onde faz sentido: asfalto molhado e piso da arena
  (clearcoat controlado pelo slider "Asfalto/piso molhado"), carros (clearcoat +
  `carpaint` com flocos/poeira), vidros/carros, armadura e lâmina do herói.
- **Contraste de superfícies:** asfalto tem grão de agregado, fissuras ocasionais
  e poças mais lisas (roughness 0,35–0,95); metal tem aço escovado (roughness
  ~0,3 / metalness ~0,95) contra ferrugem fosca (roughness ~0,86 / metalness
  ~0,18); janelas acesas têm persianas, gradiente interno e silhuetas.
- **UVs em metros:** caixas do mundo usam `boxGeometryMeterUV` (UV = tamanho real
  da face) e cada conjunto define `tile` em metros; cilindros (pilares, tambores,
  obelisco) têm UVs convertidas para metros; o piso da arena ganhou disco
  superior com UV planar e a muralha virou caixas próprias com deslocamento de
  UV por segmento para quebrar a repetição. Edifícios e capitéis também recebem
  `uvShift` aleatório.
- **Sem `displacementMap`:** nesta fase nenhuma superfície exige deformação
  geométrica real (o relevo é feito por normal map); deslocamento de vértices
  fica reservado para onde houver ganho visual de verdade (ex.: poças/ondulação
  na Fase 4).
- **Ajuste ao vivo (H → Materiais PBR):** força do relevo (normal), clearcoat
  molhado, escala de rugosidade, escala de metalicidade, escala das texturas
  (não afeta a máscara de janela) e "Resetar materiais".
- **Pré-compilação:** `renderer.compileAsync` aquece os shaders PBR (inclusive
  arena/portal fora do frustum) em segundo plano para evitar engasgo na primeira
  entrada na arena.

## O que já está no jogo (Fases 1 + 2)

- **Loop** com delta time limitado (clamp 0,05 s), FPS suavizado, hitstop Curto
  em impactos e `timeScale` global.
- **Cidade em ruínas** procedural (zona `city`): rua com prédios de alturas
  variadas, janelas instanciadas (escuras / acesas / quentes), letreiros, beco
  com caçamba e caixas, postes, carros abandonados, entulho instanciado,
  barreiras, pilha de ruínas, praça com muros e o **Portal do Umbral**.
- **Dimensão Espiritual** (zona `spirit`): arena circular com anéis rúnicos no
  piso, 8 pilares (2 tombados), muralha em ruínas, obelisco central com veios
  emissivos, fragmentos flutuantes, rochas no vazio e portal de retorno.
- **Portais** com fade de teleporte, prompt contextual (`E`) e cooldown.
- **Jogador**: rig procedural articulado (corpo, braços, pernas, espada, cachecol
  com tiras animadas), locomoção com aceleração/desaceleração, esquiva giratória
  com i-frames, combo de 3 cortes, talho pesado, habilidade espiritual, dano,
  stagger, morte e respawn.
- **Inimigos**: 8 guerreiros sombrios procedurais (5 na cidade, 3 na arena) com
  IA idle → chase → windup (telegraph) → attack → recover, retorno ao spawn,
  separação entre pares, stagger, flash de dano, recuo e morte com afundamento.
- **Câmera** em 3ª pessoa sobre o ombro: órbita por mouse, follow com damping
  independente de framerate, colisão por raycast AABB (aproxima em paredes),
  enquadramento de combate, FOV elástico (corrida/combate/velocidade), zoom em
  golpes/habilidade e tremor por trauma.
- **Física**: mundo de colisão AABB + corpo circular (raio 0,42 m), passo de
  calçada (0,14 m), colisão corporal jogador↔inimigos (ignorada durante a
  esquiva), limites por zona.
- **HUD** em DOM: FPS, zona, contador de ameaças, barras de vida/espírito/stamina,
  cartão de habilidade com cooldown, prompt de portal, barras de vida dos
  inimigos projetadas, números de dano flutuantes, flash de dano, fade de
  teleporte, overlay inicial e tela de morte.
- **Painel lil-gui** (`H`): Simulação, Jogador, Câmera, Iluminação e Debug
  (pixel ratio, colisores, HUD, invulnerável, reset). Pastas recolhidas; painel
  oculto por padrão. Abrir o painel libera o mouse (sai do pointer lock).
- **Performance**: geometria reaproveitada (`UNIT_BOX`), `InstancedMesh` para
  janelas, portões, postes, pilares, muralha, entulho, raias e rochas flutuantes;
  shadow map 2048 acompanhando o jogador com frustum ortográfica de ±21 m;
  sem pós-processamento e sem transparências pesadas.

## Estrutura de pastas

```
src/
  main.ts                  bootstrap + fallback de erro
  style.css                HUD/overlay/GUI (DOM fora do canvas)
  config/
    settings.ts            parâmetros globais ajustáveis via lil-gui
    combat.ts              definições de golpes, combo e ataque inimigo
  core/
    Game.ts                orquestrador + API de debug (window.__UMBRAL__)
    Loop.ts                requestAnimationFrame + delta/FPS
    Input.ts               teclado/mouse/pointer lock/buffer de cliques
  camera/
    ThirdPersonCamera.ts   órbita, damping, colisão, FOV, zoom, shake
  physics/
    CollisionWorld.ts      AABBs, resolveCircle, raycast, debug wireframe
    CharacterMotor.ts      velocidade XZ + integração + colisão
  player/
    Player.ts              máquina de estados, recursos, combate, combo
    PlayerRig.ts           rig procedural + animação por poses
    types.ts               PlayerState / PlayerSnapshot
  combat/
    CombatSystem.ts        alvos, dano em cone/área, hitstop, câmera, HUD
    Enemy.ts               IA e estado do inimigo
    EnemyRig.ts            rig procedural do Guerreiro Sombrio
    CombatFx.ts            crescentes de corte, anéis, pilar e faíscas
    types.ts               EnemyState / EnemySnapshot
  world/
    World.ts               zonas, portais, spawns, animação de portais
    CityZone.ts            Rua das Cinzas (blockout procedural)
    SpiritZone.ts          Arena do Umbral
    Portal.ts              arco + anel + camadas aditivas
    primitives.ts          helpers de caixa/instancing
  materials/
    noise.ts               Perlin/FBM/Worley tileable (período inteiro)
    TextureFactory.ts      gera albedo + normal + ORM (DataTexture)
    TextureSets.ts         13 geradores: asfalto, calçada, tijolo, pedra, metal…
    ProceduralMaterials.ts biblioteca PBR, clearcoat, tint e tuning ao vivo
  lighting/
    Lighting.ts            céu, IBL/PMREM, FogExp2, direcional com sombra, rim, arena
    SkyDome.ts             shader do céu (nuvens, estrelas, horizonte, relâmpagos)
  ui/
    Hud.ts                 HUD em DOM e overlay
    DebugGui.ts            painel lil-gui
    TouchControls.ts       joystick/botões de toque (mobile)
  fx/                      (reservado para partículas/chuva — Fase 4)
  postprocessing/          (reservado para EffectComposer — Fase 5)
  utils/math.ts            clamp, damp, ângulos, RNG determinístico
tests/
  playtest.mjs             playthrough dirigido desktop + checagem PBR/Fase 3/tuning
  mobile.mjs               playthrough dirigido mobile (retrato + paisagem)
  phase2-probe.mjs         capturas de material + telemetria das texturas
  phase3-probe.mjs         capturas de céu/luz/neblina + telemetria ACES/IBL/fog
  perf-probe.mjs           FPS por rAF em retrato (cidade/arena)
  smoke.mjs                smoke test de boot
```

## Ajustes ao vivo (H)

- **Céu e atmosfera (Fase 3)**: exposição (ACES), IBL/ambiente, densidade e cor da neblina, cobertura e velocidade das nuvens, brilho do horizonte, estrelas, relâmpagos e resetar.
- **Materiais PBR (Fase 2)**: força do relevo (normal), asfalto/piso molhado (clearcoat), escala de rugosidade, escala de metalicidade, escala das texturas e resetar.
- **Simulação**: velocidade do tempo, hitstop.
- **Jogador**: velocidades, aceleração, esquiva (impulso/duração/custo), custos e regeneração.
- **Câmera**: FOV base, distância, ombro, altura, damping, sensibilidade, FOV de corrida/combate, zoom de habilidade, tremor.
- **Iluminação**: hemisphere, direcional, rim magenta, luz da arena, raio da sombra, shadow bias, normal bias, ligar/desligar sombras.
- **Debug**: pixel ratio máximo, mostrar colisores (wireframe), mostrar HUD, invulnerável, resetar jogador.

## Telemetria / debug

`window.__UMBRAL__` expõe:

```js
__UMBRAL__.dbg()               // estado completo (jogador, inimigos, câmera, render, FPS…)
__UMBRAL__.warp(x, z, yaw?)    // teletransporte de teste
__UMBRAL__.start()             // sai do overlay
__UMBRAL__.reset()             // respawn
__UMBRAL__.toggleGui()
__UMBRAL__.attack('light'|'heavy')
__UMBRAL__.setTimeScale(v)
```

## Teste dirigido

```bash
npm run build && npm run preview &    # build de produção em 0.0.0.0:5179
npm test                              # desktop: Playwright (Chromium + Vulkan/RTX)
npm run test:mobile                   # mobile: emulação iPhone 390×844 + 844×390
npm run test:pbr                      # capturas de material + telemetria PBR
npm run test:sky                      # capturas de céu/luz/neblina + telemetria Fase 3
```

O playtest desktop inicia o jogo, caminha, valida colisão contra prédio, executa
combo, talho pesado, esquiva, habilidade espiritual, atravessa o portal nos dois
sentidos, abre o painel e coleta erros de console + telemetria em
`tests/shots/*.png`.

O teste mobile usa emulação de toque (CDP `Input.dispatchTouchEvent`): valida
detecção `pointer: coarse`, preset de performance (pixel ratio 1,25 / sombra
1024), joystick (deslocamento e velocidade), arrasto de câmera, botões de corte,
talho, esquiva (i-frames), espírito, portal (classe `is-ready` + teleporte),
alternância de corrida, botões dentro da viewport em paisagem e ausência de
erros de console.

Última medição local (Chromium headless, ANGLE/Vulkan, RTX 3070, build de
produção): desktop 1440×900 **60 FPS**, ~712 draw calls, ~26,4 mil triângulos,
43 texturas em memória (39 procedurais + 3 do Three + IBL), geração das texturas
~1,4 s e IBL ~36–80 ms, `ready` ~1,8 s; mobile emulado 390×844@2x **60 FPS**
(FPS por rAF 60,2), ~404 draw calls, 15 mil triângulos, shadow map 1024².
O playtest valida a Fase 3: `toneMapping = ACESFilmic`, exposição 1,22,
`outputColorSpace = srgb`, `FogExp2` 0,011 `#1c2646`, `environment` presente
(intensidade 1,1), sombra `PCF (soft)` 2048² com `bias -0,0004`,
`normalBias 0,05`, `radius 2,5`, céu no grafo da cena; com o painel,
exposição 1,55, neblina 0,021 e IBL 0,5 respondem na hora. PBR: 13 conjuntos,
39 texturas, 95 materiais (10 `MeshPhysicalMaterial`, 85 com normal map).
Tudo com 0 erros de console.

> O FPS mobile foi medido em emulação no GPU da RTX 3070, não em celular real.
> Em GPU intermediária o custo deve ficar dominado por draw calls + preenchimento
> PBR + sombra PCF; a pré-compilação de shaders evita o engasgo de entrada na arena.
> O céu procedural é estilizado (nuvens FBM com bordas low-poly assumidas), não
> fotorrealista; a leitura de "tempestade fechada" ainda pode ser intensificada
> no painel (cobertura de nuvens).

## Próximas fases (não incluídas)

- **Fase 4** — chuva/partículas, poças reflexivas (Fresnel/Reflector), luz
  volumétrica, SSS aproximado, rasgos ciano/magenta no céu.
- **Fase 5** — EffectComposer: SSAO/N8AO, bloom seletivo, motion/FOV dinâmico,
  color grading + vinheta, SMAA/FXAA.
