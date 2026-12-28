# Lâmina do Umbral — Fase 5 (Core + PBR + Céu/IBL + Clima + Pós-processamento)

RPG de ação em 3ª pessoa, no navegador, com Three.js + Vite + TypeScript modular.
**Fase 1** entregou loop, controles, física/colisões, câmera, combate base, HUD e
blockout da cidade em ruínas + arena espiritual. **Fase 2** trocou a paleta
chapada por materiais PBR 100% procedurais. **Fase 3** adicionou ACES + exposição,
céu procedural (nuvens, estrelas, relâmpagos), IBL via PMREM, sombras suaves com
bias ajustável e neblina FogExp2. **Fase 4** trouxe chuva e respingos na GPU,
poças com reflexo planar, partículas espirituais reativas, luz volumétrica, SSS
aproximado e rasgos ciano/magenta no céu. **Fase 5** (esta entrega) fecha o
roadmap com **pós-processamento completo via EffectComposer**: **SSAO (N8AO)**,
**bloom HDR seletivo**, **motion blur** radial guiado por velocidade/golpe,
**OutputPass** (ACES + exposição + sRGB), **color grading + vinheta + grão** e
**SMAA/FXAA** — tudo ajustável ao vivo no painel H e com fallback para render
direto.

> O jogo roda offline, sem assets externos. As duas únicas dependências além do
> Three são `lil-gui` e `n8ao` (com `postprocessing` como peer, usada só pelo
> bundle do N8AO).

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

## FASE 5 — Pós-processamento (EffectComposer)

Cadeia de passes (ordem importa), em `src/post/PostFx.ts` + `src/post/shaders.ts`:

1. **N8AOPass (SSAO)** — substitui o RenderPass: renderiza a cena num RT HDR
   próprio e aplica oclusão ambiente (meia resolução no mobile, 8 amostras;
   16 amostras/cheia no desktop). `gammaCorrection = false` porque o
   tonemapping/sRGB é do OutputPass. Padrão: intensidade 5,0 e raio 2,2 m
   (intensidade 0 desliga o efeito sem tirar o passe de render).
2. **UnrealBloomPass** — bloom **seletivo por threshold HDR**: só o que passa de
   1,25 em linear (lâmpadas, lâminas, portais, rasgos do céu, janelas acesas)
   floresce; superfícies iluminadas (~< 0,8) não. Força 0,24 / raio 0,32; base
   bright 720×450 no desktop e 122×264 no mobile (meia resolução do buffer).
3. **MotionBlurPass** — blur radial (zoom) de 7 amostras no espaço linear,
   guiado por velocidade acima de `moveSpeed`, corrida, golpe, hitstop e esquiva
   (0,35 medido durante sprint).
4. **OutputPass** — aplica ACESFilmic + `toneMappingExposure` (1,22) + sRGB, lidos
   do renderer. Antes dele a cena inteira está em linear HDR.
5. **GradePass** — contraste (1,05), saturação (1,05), balanço tonal
   (−frio ciano / +magenta), vinheta (0,18) e grão de filme (0,10), em sRGB.
6. **SMAAPass / FXAAPass** — antialiasing final; o desktop usa SMAA e o preset
   mobile usa FXAA (toggle `none` também disponível no painel).

- **Painel H → Pós-processamento:** ligar/desligar, SSAO (intensidade e raio),
  bloom (força, threshold e raio), motion blur, vinheta, grão, saturação,
  contraste, tonalidade, antialiasing e resetar. Com "Ligado" desmarcado o Game
  volta ao `renderer.render` direto (comparação A/B e fallback de performance).
- **Render:** `renderer.info.autoReset = false` — o `Game.render()` zera a
  contagem no início do frame e o `dbg().render` passa a somar reflexo planar +
  cena + passes (≈1,35 mil draw calls/frame no desktop).
- **Resize / pixel ratio:** `composer.setPixelRatio` + `setSize` acompanham o
  renderer (inclusive quando o slider de pixel ratio muda ao vivo).

### Rodada 5.1 — polimento (sombras de contato, CAS, emissivos)

- **Sombras de contato (`fx/ContactShadows.ts`):** blob radial em shader
  (PlaneGeometry 1×1, alpha `(1 - smoothstep(0.08, 1))^1.35`, cor azul-arroxeada
  `0.012/0.014/0.032`, opacidade 0,60–0,62) pendurado na raiz do rig do herói
  (1,6 m) e de cada inimigo (1,85 m), renderOrder 5 (acima das poças/chuva).
  `depthWrite: false`, transparente, layer 0 (aparece também no reflexo planar).
- **Sharpening adaptativo (CAS) — `CasShader`:** 9 taps em sRGB depois do
  GradePass, blend `e + (e - blur) * (uSharpness * 2.4)` com clamp no min/max
  3×3 (evita halos), `uTexel = 1/buffer` atualizado no resize. Slider
  "Sharpening (CAS)" no painel, padrão 0,35 (0 = desliga, 0,9 no teste de tuning).
- **Emissivos das luminárias:** `lampHead` passou a `emissive 0xb4d0ff × 1,5`
  (frio, sem clipe branco); cones volumétricos em 0,82 de força.
- **Arena menos "lavada":** luz magenta da arena 88 → 66 com altura 5,0 → 6,5 m;
  anéis rúnicos animados 2,7 + 0,8·pulso → 2,1 + 0,6·pulso.
- **Grão** padrão 0,1 → 0,08 (CAS amplifica grão).
- Testes: `phase5-probe.mjs` e `playtest.mjs` incluem `sharpen` (0,35 padrão,
  0,9 ao vivo) e o passe `CAS` na lista de passes ativos.

## FASE 4 — Atmosfera, reflexos e efeitos dinâmicos

- **Chuva GPU (`fx/Rain.ts`):** `InstancedBufferGeometry` de quads finos animados
  só no vertex shader — queda, wrap numa caixa de 26 m ao redor da câmera, vento
  e billboard em torno da direção da queda. 2800 gotas no desktop / 1200 no
  mobile, 1 draw call. **Respingos** (190 / 64, 1 draw call): quads horizontais
  no chão com ciclo `fract()`, anéis que expandem, quebram e somem.
- **Poças com reflexo planar (`fx/PlanarReflection.ts`, `fx/Puddles.ts`):**
  câmera espelhada em y = 0 + **plano oblíquo de Lengyel** (corta abaixo do plano
  sem clipping global), render target **HDR half-float** 640×400 no desktop
  (escala 0,5, todo frame) e 0,34 a cada 2 frames no mobile. A câmera do reflexo
  vê só a layer 0; poças/chuva/respingos/partículas ficam na **layer 2 (FX)**.
  31 poças compartilham um material: máscara SDF irregular (elipse deformada por
  ruído no ângulo), Fresnel estilizado de espelho molhado (0,40→1,0), ondulação
  lenta + anéis de gotas distorcendo a amostra, blur de 3 amostras, curva de
  contraste no reflexo (escurece céu/nuvens, preserva neons) e aro úmido escuro.
  `uDebug = 1` mostra o RT cru para diagnóstico.
- **Partículas espirituais (`fx/SpiritMotes.ts`):** 360 / 200 `Points` aditivos
  (1 draw call) que sobem e derivam; no vertex shader são **empurradas** para
  longe do jogador e deixam esteira no sentido da velocidade (calculada no
  `WeatherFx`). Cores ciano/violeta/magenta com cintilação e tamanho por
  distância (`gl_PointSize`).
- **Luz volumétrica (`fx/LightShafts.ts`):** 13 feixes aditivos — 10 cones sob
  as luminárias (luz fria) + feixes do portal (ciano) e do obelisco (magenta).
  Shader com Fresnel (`|N·V|`), gradiente da fonte à ponta e cintilar; ficam na
  layer 0, então aparecem no reflexo das poças.
- **SSS aproximado (`materials/Subsurface.ts`):** `onBeforeCompile` injeta
  backlight (luz que atravessa a superfície em direção à câmera) + wrap de
  silhueta nos `MeshStandardMaterial`: cachecol/capa do herói, tecidos dos
  inimigos e cristais do obelisco. Escala global no slider "Translucidez (SSS)".
- **Rasgos no céu (`lighting/SkyDome.ts`):** três fendas afiladas e onduladas
  (ciano/magenta, com núcleo HDR e halo) no shader do céu, com tremulação; como
  o material do céu também gera o IBL, os rasgos entram no ambiente e no reflexo.
- **Painel H → Clima e efeitos:** chuva, vento, respingos, partículas
  espirituais, reflexo das poças, ondulação, luz volumétrica, rasgos no céu,
  translucidez (SSS), ligar/desligar reflexos planares e resetar.
- **Custo:** passe extra de reflexão (~586 draw calls no desktop, ~172 no
  mobile) + ~40 draw calls de FX; desktop segue em 60 FPS (~748 calls no passe
  principal) e mobile em 60 FPS emulado (413 calls).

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

## O que já está no jogo (Fases 1–5)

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
  post/
    PostFx.ts              EffectComposer: N8AO → bloom → motion → ACES → grade → CAS → AA
    shaders.ts             MotionBlurShader, GradeShader (grading/vinheta/grão) e CasShader
  types/
    n8ao.d.ts              declaração TS do N8AOPass (o pacote não traz tipos)
  materials/
    Subsurface.ts          SSS aproximado (backlight + rim) via onBeforeCompile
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
  fx/
    ContactShadows.ts      blob shadows (hero + inimigos) via shader radial
    WeatherFx.ts           orquestra clima/efeitos a partir de settings.fx
    PlanarReflection.ts    câmera espelhada + RT HDR + plano oblíquo (y = 0)
    Puddles.ts             material das poças (Fresnel, ondulação, gotas) + malhas
    Rain.ts                chuva e respingos GPU (InstancedBufferGeometry)
    SpiritMotes.ts         partículas espirituais (Points) que reagem ao jogador
    LightShafts.ts         cones/feixes aditivos (postes, portais, obelisco)
  postprocessing/          (reservado para EffectComposer — Fase 5)
  utils/math.ts            clamp, damp, ângulos, RNG determinístico
tests/
  playtest.mjs             playthrough dirigido desktop + checagens PBR/Fase 3/Fase 4
  mobile.mjs               playthrough dirigido mobile (retrato + paisagem)
  phase2-probe.mjs         capturas de material + telemetria das texturas
  phase3-probe.mjs         capturas de céu/luz/neblina + telemetria ACES/IBL/fog
  phase4-probe.mjs         capturas de chuva/poças/arena + telemetria fx e FPS
  phase5-probe.mjs         capturas com/sem pós, A/B de AO, motion e telemetria post
  reflection-probe.mjs     diagnóstico do RT do reflexo (inclui modo uDebug)
  perf-probe.mjs           FPS por rAF em retrato (cidade/arena)
  smoke.mjs                smoke test de boot
```

## Ajustes ao vivo (H)

- **Pós-processamento (Fase 5)**: ligar/desligar, SSAO (intensidade/raio), bloom (força/threshold HDR/raio), motion blur, vinheta, grão de filme, saturação, contraste, sharpening (CAS), tonalidade, antialiasing (SMAA/FXAA/none) e resetar.
- **Clima e efeitos (Fase 4)**: chuva, vento, respingos, partículas espirituais, reflexo das poças, ondulação, luz volumétrica, rasgos no céu, translucidez (SSS), reflexos planares on/off e resetar.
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
npm run test:fx                       # capturas de chuva/poças/arena + telemetria Fase 4
npm run test:post                     # capturas com/sem pós + A/B de AO + telemetria Fase 5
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
produção): desktop 1440×900 **60 FPS** (rAF 60,1–60,4 na rua e na arena),
~1.350 draw calls por frame (497 do reflexo planar + ~780 da cena + passes),
~67 mil triângulos (cena + reflexo), 71 texturas em memória, `ready` ~2,0 s;
mobile emulado 390×844@2x **60 FPS** (rAF 60,2), 625 draw calls, ~30 mil
triângulos, shadow map 1024², N8AO em meia resolução, bloom 122×264 e FXAA.
O playtest valida a Fase 5: `EffectComposer` com N8AO, UnrealBloom, MotionBlur,
Output, Grade e SMAA ativos (FXAA desligado), buffer 1440×900, bloom bright
720×450, SSAO 5,0/2,2 m, grade 1,05/1,05/0,18/0,10; com o painel, bloom 0,8,
threshold 0,7, AO 1,5, saturação 0,8, FXAA ligado e pós desligado respondem na
hora. Motion blur mede 0,35 durante sprint. Fases 3 e 4 seguem válidas
(ACES/exposição 1,22, FogExp2, IBL, PCF suave, 2800 gotas, 190 respingos,
360 partículas, 31 poças, 13 feixes, reflexo 640×400). PBR: 13 conjuntos,
39 texturas, 95 materiais. Tudo com 0 erros de console.

Rodada 5.1 (polimento): sombras de contato visíveis sob herói e inimigos (blob
radial azul-arroxeado), CAS em 0,35 sem halos, `lampHead` sem clipar em branco,
arena com a luz magenta a 75% (66/88), mais alta (6,5 m), e runas mais contidas. Revisão por
visão: rua **8,5/10** na sombra de contato e **7,8/10** no conjunto; arena
**7/10** (piso "menos lavado", sombra ainda sutil sobre asfalto escuro).

> Custo do pós: o bundle cresceu para ~1,0 MB (346 kB gzip) por causa do N8AO
> + peer `postprocessing`. Em GPU intermediária, o caminho de fallback é
> desmarcar "Ligado" no painel (render direto) ou usar FXAA em vez de SMAA.

> O FPS mobile foi medido em emulação no GPU da RTX 3070, não em celular real.
> Em GPU intermediária o custo deve ficar dominado por draw calls + preenchimento
> PBR + sombra PCF; a pré-compilação de shaders evita o engasgo de entrada na arena.
> O céu procedural é estilizado (nuvens FBM com bordas low-poly assumidas), não
> fotorrealista; a leitura de "tempestade fechada" ainda pode ser intensificada
> no painel (cobertura de nuvens).

## Roadmap concluído (Fases 1–5)

As cinco fases do briefing foram entregues. Ideias para depois (fora do escopo):
motion vectors reais para TAA, SSR para reflexos fora das poças, LUT de grading
por zona, streaming de assets/GLB, acessibilidade (remap de teclas, escala de
HUD), testes em celular físico e modo foto.
