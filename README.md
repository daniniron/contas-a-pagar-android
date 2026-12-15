# Contas a pagar (Android)

App simples para cadastrar as contas da empresa e receber notificação no dia do vencimento (e na véspera).

- Escaneia código de barras de boleto e QR Code Pix pela câmera, ou lê foto/PDF do boleto.
- Preenche valor e vencimento a partir do código e guarda a linha digitável para copiar na hora de pagar.
- Contas mensais: ao marcar como paga, o vencimento passa para o mês seguinte.
- Os dados ficam só no celular.

## Instalar
Abra a página **Releases** deste repositório no celular, baixe `ContasAPagar.apk` e instale (o Android pede para permitir a instalação de fontes desconhecidas).

Cada push na branch `main` gera uma nova versão automaticamente pelo GitHub Actions.

## Versão para Windows
O programa para computador está na pasta `desktop/` (Electron). Cada push que muda essa pasta gera um instalador `ContasAPagar-Setup.exe` na página **Releases** (versões que começam com `windows-`).

- Fica perto do relógio do Windows e abre junto com o computador, para os avisos chegarem mesmo com a janela fechada.
- Avisa na véspera e no dia do vencimento. Se o computador estava desligado, o aviso aparece quando ligar (até 3 dias depois).
- Lê o código do boleto ou Pix a partir de imagem, PDF ou print colado com Ctrl+V.
- Botões de backup e restauração salvam as contas em um arquivo .json.
