# Condutivímetro – Dashboard em tempo real (Equipe 5)

**Equipe 5:** João Victor Lemes, Bryan Esteves e Felippe Henrique  
**Tema:** Medidor de condutividade e salinidade (Química Geral)

Interface web em Python e HTML/JS que lê o Arduino em tempo real via porta serial e exibe condutividade (µS/cm), tensão, ADC e classificação do eletrólito com escala visual, gráfico ao vivo, estatísticas, calibração e exportação em CSV/PNG.

---

## Materiais Utilizados

- 1x Placa Arduino (Uno ou compatível) + cabo USB
- 1x Módulo Sensor TDS (ex.: *TDS Meter V1.0*) com sonda impermeável
- 1x Protoboard
- ~10x Jumpers (macho-macho / macho-fêmea)
- 3x LEDs (1 verde, 1 amarelo e 1 vermelho)
- 3x Resistores de **220 Ω** (proteção dos LEDs)

---

## Montagem do Arduino

### Tabela de Ligações (Pinout)

| Componente | Pino do Componente | Ligação na Protoboard / Arduino |
| :--- | :--- | :--- |
| **Módulo Sensor TDS** | `+` (VCC) | **5V** do Arduino |
| **Módulo Sensor TDS** | `-` (GND) | **GND** do Arduino (barramento negativo da protoboard) |
| **Módulo Sensor TDS** | `A` (Sinal Analógico) | Pino analógico **A0** do Arduino |
| **Sonda Impermeável** | Conector de 2 vias | Encaixada no conector branco do Módulo TDS |
| **LED Verde** *(Baixa)* | Ânodo (`+`, perna maior) | Pino digital **2** (passando por resistor de **220 Ω**) |
| **LED Verde** | Cátodo (`-`, perna menor) | **GND** |
| **LED Amarelo** *(Média)* | Ânodo (`+`, perna maior) | Pino digital **3** (passando por resistor de **220 Ω**) |
| **LED Amarelo** | Cátodo (`-`, perna menor) | **GND** |
| **LED Vermelho** *(Alta)* | Ânodo (`+`, perna maior) | Pino digital **4** (passando por resistor de **220 Ω**) |
| **LED Vermelho** | Cátodo (`-`, perna menor) | **GND** |

### Passo a passo na Protoboard
1. **Alimentação:** ligue um jumper do pino **GND** do Arduino ao barramento negativo (`-`, linha azul) da protoboard, e um jumper do **5V** do Arduino ao barramento positivo (`+`, linha vermelha).
2. **Módulo TDS:** conecte a sonda no módulo. Usando jumpers macho-fêmea, ligue o `+` do módulo no barramento **5V**, o `-` no barramento **GND** e o pino `A` diretamente na porta **A0** do Arduino.
3. **LEDs indicadores:** espete os 3 LEDs na protoboard:
   - Conecte a **perna menor (cátodo `-`)** de cada LED ao barramento **GND**.
   - Conecte um **resistor de 220 Ω** na **perna maior (ânodo `+`)** de cada LED.
   - Ligue a outra ponta de cada resistor aos pinos digitais do Arduino: **pino 2 → LED verde**, **pino 3 → LED amarelo** e **pino 4 → LED vermelho**.

```mermaid
flowchart LR
  Sonda["Sonda Impermeável"] --- TDS["Módulo Sensor TDS"]
  TDS -- "+ (VCC)" --> V5["Arduino 5V"]
  TDS -- "- (GND)" --> GND["Arduino GND"]
  TDS -- "A (Sinal)" --> A0["Arduino A0"]

  D2["Pino Digital 2"] --> R1["Resistor 220 Ω"] --> LV["LED Verde (+)"] --> GND
  D3["Pino Digital 3"] --> R2["Resistor 220 Ω"] --> LA["LED Amarelo (+)"] --> GND
  D4["Pino Digital 4"] --> R3["Resistor 220 Ω"] --> LR["LED Vermelho (+)"] --> GND
```

<details>
<summary><strong>Montagem alternativa (com bastões de grafite e resistor de 1 kΩ, sem módulo TDS)</strong></summary>

Caso utilize 2 bastões de grafite (lápis 2B/6B) com garras jacaré no lugar do módulo TDS:
1. Ligue o **5V** do Arduino ao **Bastão de Grafite 1** (fixe os dois bastões paralelos num suporte isolante sem que encostem um no outro).
2. Ligue o **Bastão de Grafite 2** a uma trilha da protoboard.
3. Nessa mesma trilha da protoboard, conecte um jumper até o pino **A0** do Arduino e um **resistor de 1 kΩ** indo para o **GND** (formando um divisor de tensão com a solução).
4. Os 3 LEDs nos pinos **2, 3 e 4** permanecem iguais.
</details>

### Código do Arduino (`.ino`)

O arquivo pronto está em `arduino/medidor_condutividade/medidor_condutividade.ino`. Grave-o na placa usando a **Arduino IDE** (velocidade serial `9600` baud). Ele recebe a calibração enviada pela interface web pela porta serial (`CAL:<leitura>,<cond>` / `CAL_RESET`), atualiza os **LEDs físicos na hora** e salva na memória **EEPROM** do Arduino (lembra mesmo após desligar):

```cpp
#include <EEPROM.h>

const int PINO_SENSOR = A0;
const int LED_VERDE = 2;
const int LED_AMARELO = 3;
const int LED_VERMELHO = 4;

const float LEITURA_PADRAO_DEFAULT = 230.0;
const float CONDUTIVIDADE_PADRAO_DEFAULT = 1413.0;

const float LIMIAR_FRACO = 300.0;
const float LIMIAR_FORTE = 1900.0;

const unsigned int EEPROM_MAGIC = 0xC0D1;
struct CalibracaoEEPROM {
  unsigned int magic;
  float leituraPadrao;
  float condutividadePadrao;
};

float leituraPadrao = LEITURA_PADRAO_DEFAULT;
float condutividadePadrao = CONDUTIVIDADE_PADRAO_DEFAULT;
String bufferComando = "";

void salvarCalibracao() {
  CalibracaoEEPROM dados = { EEPROM_MAGIC, leituraPadrao, condutividadePadrao };
  EEPROM.put(0, dados);
}

void carregarCalibracao() {
  CalibracaoEEPROM dados;
  EEPROM.get(0, dados);
  if (dados.magic == EEPROM_MAGIC &&
      dados.leituraPadrao > 0.0 && dados.leituraPadrao < 1024.0 &&
      dados.condutividadePadrao > 0.0 && dados.condutividadePadrao < 100000.0) {
    leituraPadrao = dados.leituraPadrao;
    condutividadePadrao = dados.condutividadePadrao;
  } else {
    leituraPadrao = LEITURA_PADRAO_DEFAULT;
    condutividadePadrao = CONDUTIVIDADE_PADRAO_DEFAULT;
  }
}

void imprimirCalibracao() {
  Serial.print("CAL_OK | Leitura: ");
  Serial.print(leituraPadrao, 2);
  Serial.print(" | Condutividade: ");
  Serial.println(condutividadePadrao, 2);
}

void executarComando(String cmd) {
  cmd.trim();
  if (cmd.startsWith("CAL:")) {
    int virgula = cmd.indexOf(',');
    if (virgula > 4) {
      float novaLeitura = cmd.substring(4, virgula).toFloat();
      float novaCond = cmd.substring(virgula + 1).toFloat();
      if (novaLeitura > 0.0 && novaCond > 0.0) {
        leituraPadrao = novaLeitura;
        condutividadePadrao = novaCond;
        salvarCalibracao();
        imprimirCalibracao();
      }
    }
  } else if (cmd == "CAL_RESET") {
    leituraPadrao = LEITURA_PADRAO_DEFAULT;
    condutividadePadrao = CONDUTIVIDADE_PADRAO_DEFAULT;
    salvarCalibracao();
    imprimirCalibracao();
  } else if (cmd == "CAL_GET") {
    imprimirCalibracao();
  }
}

void processarComandos() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (bufferComando.length() > 0) {
        executarComando(bufferComando);
        bufferComando = "";
      }
    } else if (bufferComando.length() < 48) {
      bufferComando += c;
    }
  }
}

void setup() {
  Serial.begin(9600);
  pinMode(LED_VERDE, OUTPUT);
  pinMode(LED_AMARELO, OUTPUT);
  pinMode(LED_VERMELHO, OUTPUT);
  carregarCalibracao();
  imprimirCalibracao();
}

void loop() {
  processarComandos();

  long soma = 0;
  for (int i = 0; i < 30; i++) {
    soma += analogRead(PINO_SENSOR);
    delay(10);
  }
  float leituraMedia = soma / 30.0;
  float tensao = leituraMedia * (5.0 / 1023.0);

  float condutividade = 0.0;
  if (leituraMedia > 2.0) {
    condutividade = (leituraMedia / leituraPadrao) * condutividadePadrao;
  }

  Serial.print("ADC: ");
  Serial.print((int)leituraMedia);
  Serial.print(" | Tensao: ");
  Serial.print(tensao, 2);
  Serial.print(" V | Condutividade: ");
  Serial.print(condutividade, 1);
  Serial.print(" uS/cm | ");

  if (condutividade < 50) {
    digitalWrite(LED_VERDE, LOW);
    digitalWrite(LED_AMARELO, LOW);
    digitalWrite(LED_VERMELHO, LOW);
    Serial.println("SEM MEDIDA");
  } else if (condutividade < LIMIAR_FRACO) {
    digitalWrite(LED_VERDE, HIGH);
    digitalWrite(LED_AMARELO, LOW);
    digitalWrite(LED_VERMELHO, LOW);
    Serial.println("Nao-eletrolito / Baixa");
  } else if (condutividade >= LIMIAR_FRACO && condutividade < LIMIAR_FORTE) {
    digitalWrite(LED_VERDE, LOW);
    digitalWrite(LED_AMARELO, HIGH);
    digitalWrite(LED_VERMELHO, LOW);
    Serial.println("Eletrolito fraco / Media");
  } else if (condutividade >= LIMIAR_FORTE) {
    digitalWrite(LED_VERDE, LOW);
    digitalWrite(LED_AMARELO, LOW);
    digitalWrite(LED_VERMELHO, HIGH);
    Serial.println("Eletrolito forte / Alta");
  }

  delay(500);
}
```

---

## Como rodar o Dashboard Web

### No Windows (mais rápido)
1. Extraia ou baixe esta pasta.
2. Dê dois cliques em **`instalar_requirements.bat`** (apenas na primeira vez, com internet, para instalar `flask` e `pyserial`).
3. Dê dois cliques em **`iniciar_sistema.bat`** — ele inicia o servidor Python e abre automaticamente o navegador em **http://localhost:5001**.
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

## Calibração (sincronizada com os LEDs)
Coloque a sonda na solução padrão (1413 µS/cm), confirme o valor em **Condutividade padrão** e clique em **Usar leitura atual como padrão** (ou digite os valores e clique em **Enviar calibração ao Arduino**). O dashboard envia a calibração pela porta serial, **os LEDs físicos passam a usar os novos valores na hora** e o Arduino salva na **EEPROM** para lembrar mesmo após desligar. O botão **Restaurar padrão (230 / 1413)** também restaura a EEPROM e os LEDs.

## Arquivos do projeto
- `arduino/medidor_condutividade/medidor_condutividade.ino` – código do Arduino com calibração serial + EEPROM
- `instalar_requirements.bat` – cria o `.venv` no Windows e instala `requirements.txt`
- `iniciar_sistema.bat` – inicia o servidor e abre `http://localhost:5001` no navegador
- `app.py` – servidor Flask, leitura/escrita serial, SSE; salva um CSV bruto por sessão em `dados/`
- `templates/index.html`, `static/` – interface web (Chart.js incluído localmente para funcionar offline)
