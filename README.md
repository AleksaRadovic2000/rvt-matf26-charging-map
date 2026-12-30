# EV punjači u Srbiji

Leaflet mapa prikazuje punjače iz lokalne DynamoDB tabele. Po otvaranju prikazuje celu Srbiju. Unos grada sužava prikaz, a pretraga sa praznim poljem ponovo prikazuje sve lokacije. Lambda `syncChargers` osvežava podatke sa [Open Charge Map-a](https://openchargemap.org/) pri pokretanju i zatim svakih pet minuta. Lambda `getChargers` obrađuje `GET /chargers`. Statičku stranicu servira S3. Svi AWS resursi rade u lokalnom MiniStack-u.

![Arhitektura projekta](docs/architecture.png)

## Priprema

Za komandu ispod potrebni su Windows PowerShell, pokrenut Docker sa Compose v2 koji podržava `up --wait`, slobodni portovi 4566 i 4577 i Chrome ili Firefox. Docker pokreće Node.js i npm. Pri prvom pokretanju potreban je internet za Docker slike, npm pakete i OCM podatke. Pregledač preuzima Leaflet i podlogu mape preko interneta.

Iz korena repozitorijuma jednom napravi lokalnu konfiguraciju ako je već nemaš.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

U [OCM profilu](https://openchargemap.org/) pod **My Apps** registruj aplikaciju. U lokalnom fajlu `.env` zameni `your-key-here` svojim ključem. Za ovu aplikaciju koristi zaseban Compose projekat tako što ćeš imati i drugi red iz primera. Git ignoriše `.env`.

```dotenv
OCM_API_KEY=your-key-here
COMPOSE_PROJECT_NAME=ev-chargers
```

## Pokretanje

Iz korena repozitorijuma pokreni jednu komandu.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start.ps1
```

Opcija za izvršavanje skripte važi samo za taj PowerShell proces. Skripta redom obavlja sledeće korake.

1. Proverava lokalnu konfiguraciju i pokreće MiniStack i StackDeck. Čeka proveru spremnosti emulatora.
2. Instalira verzije npm paketa iz `package-lock.json` komandom `npm ci` u Docker-u.
3. Postavlja resurse iz `serverless.yml`. Uspešan deploy automatski pokreće prvi uvoz čim postoje tabele i Lambda. Ako OCM ne odgovori, sajt se ipak postavlja. Mapa prikazuje „Podaci još nisu dostupni. Osvežite stranicu za nekoliko minuta.“ Zakazana sinhronizacija ponovo pokušava za pet minuta.
4. Postavlja fajlove iz `web/` na S3 i ispisuje red **Open** sa adresom koja uključuje aktuelni API. Otvori ceo link u pregledaču. Za proveru upiši **Novi Sad** i klikni **Pretraži**.

## Filteri punjača

Izaberi verifikaciju i najmanji broj evidentiranih priključaka, pa klikni **Pretraži**. Prazno polje grada obuhvata celu Srbiju. Izborom „Svi statusi“ i „Bez minimuma“ uklanjaš oba filtera.

Primer kombinovanog upita je `GET /chargers?town=Novi+Sad&verification=verified&minConnectors=2`. Svi parametri su opcioni. Parametar `verification` prihvata `verified`, `unverified` i `unknown`, a `minConnectors` pozitivan ceo broj. Neispravna vrednost vraća HTTP 400. Delimičan zbir prolazi filter ako već evidentirane količine dostižu minimum.

Lambda prosleđuje uslove DynamoDB-u kroz `FilterExpression`. Za grad koristi `Query` nad indeksom `TownIndex`, a za celu Srbiju `Scan`. DynamoDB primenjuje filter nakon čitanja svake stranice. API prolazi kroz sve stranice pre izračunavanja ukupnog broja rezultata.

## Punjači u blizini

Izaberi „U blizini“, odaberi 10, 20, 30 ili 50 km i klikni na mapu ili na „Moja lokacija“. Promena poluprečnika zadržava centar. Lista prikazuje udaljenost vazdušnom linijom i otvara marker klikom na naziv.

Ruta `GET /chargers/nearby?lat=44.81&lon=20.46&radiusKm=10` koristi postojeću Lambdu i iste opcione filtere kao pretraga po gradu. Lambda čita lokalnu DynamoDB tabelu, računa udaljenost Haversine formulom i vraća zapise unutar kruga sortirane po `distanceKm`.

## Logovi i ponovno pokretanje

Ako neki korak prekine pokretanje, pogledaj naslov koraka i grešku iznad njega. Za grešku pri uvozu pogledaj log prve Lambde, a za grešku pri pretrazi log druge. Tabele, funkcije i bucket možeš pregledati u [StackDeck-u](http://localhost:4577).

| PowerShell komanda | Namena |
|---|---|
| `docker compose ps` | Stanje servisa |
| `docker compose logs --tail 50 ministack` | Poslednje poruke emulatora |
| `.\bin\npm.cmd run logs -- syncChargers` | Logovi uvoza |
| `.\bin\npm.cmd run logs -- getChargers` | Logovi API-ja |
| `.\bin\npm.cmd run upload` | Ponovno postavljanje stranice i ispis linka |
| `docker compose down` | Gašenje okruženja i gubitak lokalnih resursa emulatora |

Ako je port zauzet, proveri koji Compose projekat ga koristi komandom `docker compose ls`. Posle gašenja ponovi komandu za pokretanje i otvori nov ispisani link, jer ponovo kreiran API može dobiti novi ID.
