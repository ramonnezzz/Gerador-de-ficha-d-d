# Gerador Web de Ficha D&D 5.5e

Sistema web local para preencher a ficha editável `Ficha-DD-2024-em-PT-BR-Editavel.pdf` e exportar um novo PDF com os dados aplicados.
Também pode enviar o PDF preenchido para o email do jogador e do mestre via SMTP, sem salvar os dados em banco.

## Como rodar

1. Instale as dependências:

   ```bash
   npm install
   ```

2. Gere os metadados e as imagens da ficha:

   ```bash
   npm run extract-template
   ```

3. Inicie o servidor:

   ```bash
   npm run dev
   ```

4. Abra `http://localhost:3000`.

## Configurar envio de email

O envio usa SMTP. Copie o exemplo de variáveis:

```bash
cp .env.example .env
```

Edite `.env` com os dados do seu provedor:

```ini
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=usuario@example.com
SMTP_PASS=senha-ou-app-password
MAIL_FROM="Gerador de Ficha D&D <usuario@example.com>"
```

Se o SMTP não estiver configurado, o app continua gerando e baixando o PDF, mas desativa o botão de envio por email.

## O que o sistema faz

- Sobrepõe inputs HTML diretamente nas posições reais dos 431 campos do PDF.
- Persiste os dados digitados em `localStorage`.
- Exporta os valores atuais em JSON.
- Importa um JSON salvo anteriormente.
- Gera um PDF preenchido via `pdf-lib`.
- Permite nomear o PDF antes de baixar ou enviar.
- Envia o PDF como anexo para jogador e mestre via SMTP configurado.
- Opcionalmente achata o PDF final para melhorar compatibilidade entre leitores.
- Não salva dados nem PDFs em banco ou disco no servidor durante o envio.

## API

### `GET /api/template`

Retorna os metadados extraídos da ficha, incluindo páginas, posições e tipos dos campos.

### `POST /api/fill`

Corpo JSON:

```json
{
  "fileName": "Tharion - Guerreiro.pdf",
  "fields": {
    "Esquerda Centro Single 12": "Seu personagem",
    "Caixa de sele#C3#A7#C3#A3o 1": true
  },
  "options": {
    "flatten": false
  }
}
```

Resposta: PDF binário com a ficha preenchida.

### `GET /api/email-status`

Retorna se o SMTP está configurado para envio.

### `POST /api/send`

Corpo JSON:

```json
{
  "fields": {
    "Esquerda Centro Single 12": "Seu personagem"
  },
  "options": {
    "flatten": false
  },
  "delivery": {
    "fileName": "Tharion - Guerreiro.pdf",
    "playerEmail": "jogador@example.com",
    "masterEmail": "mestre@example.com"
  }
}
```

Resposta JSON confirmando envio. O PDF é gerado em memória e anexado em dois emails separados.
