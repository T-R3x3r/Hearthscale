# WLAN / Heimnetz / Smart Home (Stand Sept 2026)

## WLAN

- Router: Linkhaus FX 6400 (vom Anbieter, Glasfaser), im Medienschrank im Flur
- WLAN-Name: Holunder14 (2,4 + 5 GHz, Band Steering an)
- Passwort steht auf dem Router (Aufkleber unten) und auf der Merkkarte in der Küchenschublade - nie geändert
- Gast-WLAN: Holunder14-Gast, an seit Milas Geburtstag, QR-Code hängt am Kühlschrank
- Repeater im Kinderzimmer per WPS verbunden, 5 GHz auf Kanal 36
- Router-Oberfläche: 192.168.20.1, Gerätekennwort im Passwortmanager (nicht hier aufschreiben!)

## Feste IPs (DHCP-Reservierung)

| Gerät                        | IP                      |
| ---------------------------- | ----------------------- |
| NAS (Fotos, Backups)         | 192.168.20.10           |
| Drucker Arbeitszimmer        | 192.168.20.20           |
| Smart-Home-Zentrale (Zigbee) | 192.168.20.30           |
| Tobias Firmenlaptop          | DHCP, nicht reservieren |

DHCP-Bereich .100 bis .199

## Smart Home

- Heizkörperthermostate (Zigbee): Wohnzimmer 21 °C, Kinderzimmer 20 °C, Bad 22 °C (6-8 + 18-21 Uhr), Schlafzimmer 18 °C
- Nachtabsenkung 22:00–05:30 überall auf 17 °C
- Fenster-offen-Erkennung an (Thermostat geht auf 7 °C)
- Zwischenstecker Waschmaschine misst Verbrauch, Push aufs Handy wenn fertig (unter 3 W für 5 min)
- Zwischenstecker Kaffeemaschine: Mo-Fr 6:15-9:00 an, sonst aus
- Bewegungsmelder Flur -> Licht 20 % nachts (wegen Bruno)
- Urlaubsmodus: alles auf 16 °C, Licht zufällig 19-23 Uhr

## ToDo

- [ ] Router-Firmware prüfen (letztes Update Juni)
- [ ] Repeater ins Arbeitszimmer umziehen?
