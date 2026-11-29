# Clima real da partida (RF15)

Pedido fora da planilha: até a Sprint 2, o fator clima entrava sempre neutro.
O Football-Data não informa o estádio de cada jogo, e não havia chave do
OpenWeatherMap. Agora o clima vem do **Open-Meteo**, uma API pública e
gratuita que não pede chave.

## Como funciona

1. **Estádio.** O Football-Data devolve, para cada clube, o nome do estádio
   (texto) e o endereço da sede. `FootballDataProvider.fetchVenues` transforma
   isso em estádios, com chave derivada do nome (`fd-venue:allianz-parque`).
   Clubes que dividem estádio, como Flamengo e Fluminense, ficam com um
   registro só.
2. **Partida → estádio.** O Football-Data também não diz onde cada jogo
   acontece, então a partida recebe o estádio do mandante.
3. **Coordenadas.** `venueGeocodingService` tira a cidade do fim do endereço
   ("… Cidade[, UF] CEP") e consulta a geocodificação do Open-Meteo.
   Como não há separador entre bairro e cidade, testa as últimas 4, 3, 2 e 1
   palavras e fica com a primeira que existe como cidade no país do clube,
   com pelo menos 5 mil habitantes. Um bairro homônimo (PPLX) ou um vilarejo
   nunca vence. Roda no fim de cada sincronização e por
   `npm run venues:geocode`, memorizando por cidade.
4. **Previsão.** `OpenMeteoWeatherProvider` pede a previsão horária do dia
   do jogo e fica com a hora mais próxima do apito. Traduz o código WMO
   (céu limpo, chuva forte, trovoada…), devolve temperatura, sensação,
   umidade, vento e chuva, e guarda em cache por 30 min
   (`CACHE_TTL_WEATHER`).

Ordem de escolha do provedor (`providers/index.js`): OpenWeatherMap, se
houver chave; senão Open-Meteo; nos testes, a previsão local determinística.

## Onde aparece

- O cartão de clima no detalhe da partida (aba Geral).
- O fator clima da confiança do palpite (`analysisService.weatherStability`,
  peso de 15%): chuva e vento derrubam a estabilidade e favorecem o empate.
- O mapa de estádios, que passa a ter pontos.

## Verificação

| Item | Onde | Verificação |
|---|---|---|
| Previsão | `providers/weather/OpenMeteoWeatherProvider.js` | `tests/unit/weather.test.js`: hora mais próxima, códigos WMO, cache por dia, fora da janela → null sem chamar a API. Uma chamada real validou o formato (São Paulo, +2 dias: 22 °C, garoa). |
| Cidade a partir do endereço | `services/venueGeocodingService.js` | Candidatos conferidos nos 96 clubes de BSA, PL, PD e CL. Testes com endereços reais: Rio de Janeiro, Londres, Madri, Newcastle upon Tyne, Roma. |
| Geocodificação | idem | Teste com `fetch` simulado: do candidato mais longo ao mais curto, memorizado por cidade. Integração: grava as coordenadas no estádio. |
| Ingestão | `FootballDataProvider`, `ingestionService.upsertVenues` | Uma sincronização sem coordenadas não apaga as que a geocodificação já achou (teste de integração). |

## Limitações

- **Coordenada da cidade, não do estádio.** A geocodificação do Open-Meteo
  é de lugares (GeoNames), não de estádios. Os clubes de Londres caem no mesmo
  ponto. Para o clima isso basta, mas o mapa empilha os clubes da mesma cidade.
- **Estádio do mandante.** Jogo em campo neutro aparece com o clima da casa do
  mandante.
- **Janela da previsão:** até 16 dias à frente e 92 para trás. Fora disso, o
  detalhe fica sem clima e o fator entra neutro, como antes.
- Alguns endereços ficam sem cidade reconhecível (o Sabah FK não tem endereço;
  "Donets’k" pode não casar). Essas partidas seguem sem clima, e a tentativa
  só se repete depois de uma semana.

## Como ativar num banco já sincronizado

```bash
cd backend
npx sequelize-cli db:migrate        # colunas address, country_code e geocoded_at em venues
# depois, uma sincronização (POST /api/v1/admin/sync) cria os estádios,
# liga as partidas ao estádio do mandante e geocodifica no fim.
npm run venues:geocode              # opcional: só a geocodificação
```
