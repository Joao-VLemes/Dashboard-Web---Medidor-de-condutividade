#include <EEPROM.h>

const int PINO_SENSOR = A0;
const int LED_VERDE = 2;
const int LED_AMARELO = 3;
const int LED_VERMELHO = 4;

const float LEITURA_PADRAO_DEFAULT = 230.0;
const float CONDUTIVIDADE_PADRAO_DEFAULT = 1413.0;

const float LIMIAR_FRACO = 300.0;
const float LIMIAR_FORTE = 1900.0;

// Estrutura salva na EEPROM para lembrar a calibracao mesmo apos desligar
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
