"""Blueprint statistici — dashboard-ul utilizatorului (T20). Se bazează pe vederile din db/05.

    GET /api/statistici   -> {
        sumar:      {nr_locuri, nr_tari, nr_tari_total, nr_continente, nr_judete, nr_judete_total,
                     procent_judete, nr_calatorii, km_total, nr_obiective_vizitate, nr_dorinte},
        categorii:  [{categorie, nr_locuri}],
        ani:        [{an, nr_locuri}]                  (doar locurile cu data_vizita),
        continente: [{continent, nr_tari, nr_locuri}],
        tari:       [{cod_iso3, nume_ro, nr_locuri, prima_vizita}],
        regiuni:    [{regiune, judete_vizitate, judete_total, completa}],
        calatorii:  [{id, titlu, km, nr_locuri}]       (top 5 după km)
    }
Statisticile pentru profilul unui prieten vin cu T36 (vizibilitate).
"""
from __future__ import annotations

from flask import Blueprint, jsonify

from ..db import interogare
from ..securitate import autentificat, utilizator_curent

bp = Blueprint("statistici", __name__)


def statistici_utilizator(uid: int) -> dict:
    p = {"uid": uid}
    sumar = interogare(
        """select
             (select count(*) from app.locatii where utilizator_id = %(uid)s)::int              as nr_locuri,
             (select count(*) from app.v_tari_vizitate where utilizator_id = %(uid)s)::int      as nr_tari,
             (select count(*) from app.tari)::int                                               as nr_tari_total,
             (select count(distinct continent) from app.v_tari_vizitate where utilizator_id = %(uid)s)::int
                                                                                                 as nr_continente,
             (select count(*) from app.v_judete_vizitate where utilizator_id = %(uid)s)::int    as nr_judete,
             (select count(*) from app.judete)::int                                             as nr_judete_total,
             (select count(*) from app.calatorii where utilizator_id = %(uid)s)::int            as nr_calatorii,
             (select coalesce(sum(km), 0) from app.v_calatorii_km where utilizator_id = %(uid)s)::float
                                                                                                 as km_total,
             (select count(*) from app.locatii where utilizator_id = %(uid)s and obiectiv_id is not null)::int
                                                                                                 as nr_obiective_vizitate,
             (select count(*) from app.dorinte where utilizator_id = %(uid)s)::int              as nr_dorinte""",
        p, unul=True)
    sumar["procent_judete"] = round(100 * sumar["nr_judete"] / sumar["nr_judete_total"], 1) \
        if sumar["nr_judete_total"] else 0.0

    categorii = interogare(
        """select categorie::text as categorie, count(*)::int as nr_locuri
             from app.locatii where utilizator_id = %(uid)s group by 1 order by 2 desc, 1""", p)
    ani = interogare(
        """select extract(year from data_vizita)::int as an, count(*)::int as nr_locuri
             from app.locatii where utilizator_id = %(uid)s and data_vizita is not null
            group by 1 order by 1""", p)
    continente = interogare(
        """select continent, count(*)::int as nr_tari, sum(nr_locuri)::int as nr_locuri
             from app.v_tari_vizitate where utilizator_id = %(uid)s group by 1 order by 2 desc, 1""", p)
    tari = interogare(
        """select cod_iso3, nume_ro, nr_locuri, prima_vizita
             from app.v_tari_vizitate where utilizator_id = %(uid)s order by nr_locuri desc, nume_ro""", p)
    regiuni = interogare(
        """select j.regiune, count(v.judet_id)::int as judete_vizitate, count(*)::int as judete_total,
                  count(v.judet_id) = count(*) as completa
             from app.judete j
             left join app.v_judete_vizitate v on v.judet_id = j.id and v.utilizator_id = %(uid)s
            group by j.regiune order by 2 desc, 1""", p)
    calatorii = interogare(
        """select c.id, c.titlu, k.km::float as km, k.nr_locuri
             from app.calatorii c join app.v_calatorii_km k on k.calatorie_id = c.id
            where c.utilizator_id = %(uid)s and k.km > 0
            order by k.km desc limit 5""", p)

    for t in tari:
        t["prima_vizita"] = t["prima_vizita"].isoformat() if t["prima_vizita"] else None
    return {"sumar": sumar, "categorii": categorii, "ani": ani, "continente": continente,
            "tari": tari, "regiuni": regiuni, "calatorii": calatorii}


@bp.get("", strict_slashes=False)
@autentificat
def statistici():
    return jsonify(statistici_utilizator(utilizator_curent()["id"]))
