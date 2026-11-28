OBRÁZKY MÁP PRE RADAR
=====================
Na stránke turnaja v záložke Vzhľad klikni "Nahrať obrázky máp", alebo ich skopíruj sem.

Názov súboru = názov mapy v CS2:  de_mirage.png  de_dust2.png  de_inferno.png  de_nuke.png
de_ancient.png  de_anubis.png  de_train.png  de_overpass.png  de_vertigo.png

Obrázok má byť štvorcový radar mapy (ideálne 1024×1024 px).
Pre známe mapy program pozná, ako na obrázok premietnuť pozície hráčov.
Ak bodky nesedia, vytvor súbor de_mapa.json, napríklad:
  {"pos_x": -3230, "pos_y": 1713, "scale": 5.0}
(pos_x a pos_y = herné súradnice ľavého horného rohu obrázka, scale = jednotiek na pixel pri 1024 px)

Bez obrázka radar funguje tiež – bodky hráčov sú na mriežke.
