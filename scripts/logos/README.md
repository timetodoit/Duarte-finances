# Logos das marcas

Os logos ficam em `public/logos/<slug>.png` (64 px) e são servidos pela própria app —
o browser nunca pede nada a terceiros. A correspondência comerciante → logo está em
`lib/merchants/brands.ts`.

Para acrescentar uma marca:
1. Junta uma linha a `brands.txt` (`slug dominio1 dominio2 …`).
2. `bash scripts/logos/fetch.sh < scripts/logos/brands.txt` (precisa de acesso a `t1.gstatic.com`).
3. Confirma o PNG à vista (alguns sites devolvem ícones genéricos), copia para `public/logos/`
   e acrescenta o padrão em `lib/merchants/brands.ts`.
