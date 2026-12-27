# postprocessing/ — reservado para a FASE 5

Aqui entra o EffectComposer (SSAO/N8AO → bloom seletivo → color grading/vinheta
→ SMAA/FXAA). A Fase 1 renderiza direto com `WebGLRenderer.render()`, sem
pós-processamento.
