# Condutivímetro – Dashboard em tempo real (Equipe 5)

Interface web que lê os dados do Arduino pela porta serial e mostra ADC, tensão, condutividade e classificação ao vivo, com escala indicadora, gráfico, estatísticas, calibração e exportação CSV/PNG.

## Como rodar no Windows (mais rápido)
1. Extraia o arquivo `.zip` em uma pasta.
2. Dê dois cliques em **`instalar_requirements.bat`** (precisa fazer apenas na primeira vez, com internet, para baixar `flask` e `pyserial`).
3. Dê dois cliques em **`iniciar_sistema.bat`** — ele inicia o servidor Python e já abre automaticamente o navegador em **http://localhost:5001**.
4. Conecte o Arduino por USB, **feche o Monitor Serial da IDE Arduino** (ele ocupa a porta `COM`), selecione a porta no topo da página e clique em **Conectar**.

*(Sem o Arduino conectado, escolha **Modo simulação (sem Arduino)** na lista de portas para testar).*

### No Mac (macOS)
```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python app.py
```
Depois abra **http://localhost:5001** no navegador.

---

---

## Calibração (sincronizada com os LEDs)
Coloque a sonda na solução padrão (1413 µS/cm), confirme o valor em **Condutividade padrão** e clique em **Usar leitura atual como padrão** (ou digite os valores e clique em **Enviar calibração ao Arduino**). O dashboard envia a calibração pela porta serial, **os LEDs físicos passam a usar os novos valores na hora** e o Arduino salva na **EEPROM** para lembrar mesmo após desligar. O botão **Restaurar padrão (230 / 1413)** também restaura a EEPROM e os LEDs.

## Arquivos do projeto
- `arduino/medidor_condutividade/medidor_condutividade.ino` – código do Arduino com calibração serial + EEPROM
- `instalar_requirements.bat` – cria o `.venv` no Windows e instala `requirements.txt`
- `iniciar_sistema.bat` – inicia o servidor e abre `http://localhost:5001` no navegador
- `app.py` – servidor Flask, leitura/escrita serial, SSE; salva um CSV bruto por sessão em `dados/`
- `templates/index.html`, `static/` – interface web (Chart.js incluído localmente para funcionar offline)
