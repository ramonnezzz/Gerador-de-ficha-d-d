# Gerador Web de Ficha D&D 5E

Sistema web para preencher a ficha editável brasileira de D&D 5E e gerar uma nova cópia em PDF com os dados aplicados.

O projeto oferece uma interface visual sobre a própria ficha original: os campos HTML são posicionados diretamente sobre as áreas editáveis do PDF, permitindo que o usuário preencha o personagem vendo a folha final como referência.

## Funcionalidades

- Preenchimento visual da ficha em cima das páginas reais do PDF.
- Suporte aos 333 campos editáveis compatíveis extraídos do arquivo original.
- Campos de texto, áreas multilinha e caixas de seleção.
- Persistência temporária no navegador via `localStorage`.
- Exportação e importação dos dados em JSON.
- Geração de PDF preenchido via `pdf-lib`.
- Opção para achatar o PDF final e melhorar compatibilidade com leitores.
- Nomeação personalizada do arquivo PDF.
- Download direto do PDF preenchido.

## Privacidade

O sistema não usa banco de dados.

Os dados preenchidos ficam salvos apenas no navegador do usuário para preservar o progresso local. No servidor, a ficha é processada em memória para gerar o PDF, sem salvar os dados ou o arquivo final em disco.

## Estrutura Geral

- `public/`: interface web, estilos, imagens da ficha e template PDF.
- `src/`: servidor Express e geração do PDF.
- `scripts/`: extração de metadados e imagens do PDF original.

## Entrega

O app foi preparado para hospedagem em ambiente Node.js serverless, com suporte específico ao fluxo da Vercel. O frontend estático e a API Express rodam no mesmo projeto, e o PDF final é entregue por download.
