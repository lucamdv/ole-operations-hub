import argparse
import json
import math
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile


TABLE = "{urn:oasis:names:tc:opendocument:xmlns:table:1.0}"
OFFICE = "{urn:oasis:names:tc:opendocument:xmlns:office:1.0}"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def read_populations(path):
    with ZipFile(path) as workbook:
        root = ElementTree.fromstring(workbook.read("content.xml"))
    states, cities = list(root.iter(TABLE + "table"))

    state_pop = {}
    for row in states.findall(TABLE + "table-row"):
        cells = row.findall(TABLE + "table-cell")
        if len(cells) >= 2 and OFFICE + "value" in cells[1].attrib:
            state_pop["".join(cells[0].itertext()).strip()] = int(cells[1].attrib[OFFICE + "value"])

    city_pop = {}
    for row in cities.findall(TABLE + "table-row"):
        cells = row.findall(TABLE + "table-cell")
        if len(cells) < 5:
            continue
        state = "".join(cells[1].itertext()).strip()
        city = "".join(cells[2].itertext()).strip()
        if state.isdecimal() and city.isdecimal() and OFFICE + "value" in cells[4].attrib:
            city_pop[f"{int(state):02}{int(city):05}"] = int(cells[4].attrib[OFFICE + "value"])
    return state_pop, city_pop


def project(longitude, latitude, *_):
    # Lambert cylindrical equal-area, standard parallel 15° S and central meridian 54° W.
    parallel = math.cos(math.radians(15))
    return (
        round((longitude + 54) * parallel * 100, 1),
        round(-math.degrees(math.sin(math.radians(latitude))) * 100 / parallel, 1),
    )


def ring_area(ring):
    return abs(sum(x * next_y - next_x * y for (x, y), (next_x, next_y) in zip(ring, ring[1:])))


def shape(feature):
    code = feature["properties"]["codarea"]
    geom = feature["geometry"]
    polygons = geom["coordinates"]
    if geom["type"] == "Polygon":
        polygons = [polygons]
    elif geom["type"] != "MultiPolygon":
        raise ValueError(f"Unexpected shape type {geom['type']}")
    rings = []
    for polygon in polygons:
        for source in polygon:
            points = []
            for position in source:
                point = project(*position)
                if not points or points[-1] != point:
                    points.append(point)
            if len(points) >= 4 and ring_area(points) > 0:
                rings.append(points)
    points = [point for ring in rings for point in ring]
    xs, ys = zip(*points)
    biggest = max(rings, key=ring_area)
    label_x, label_y = zip(*biggest)
    label = [round(sum(label_x) / len(label_x), 1), round(sum(label_y) / len(label_y), 1)]
    path = "".join(
        "M" + "L".join(f"{x:g},{y:g}" for x, y in ring[:-1]) + "Z" for ring in rings
    )
    return [code, path, [min(xs), min(ys), max(xs), max(ys)], label]


def main():
    parser = argparse.ArgumentParser(description="Generate local geography files from public IBGE downloads.")
    parser.add_argument("source", type=Path, help="Directory with v4-BR.json, v4-<UF>.json, municipios.json and pop2026.ods")
    args = parser.parse_args()

    repo = Path(__file__).resolve().parents[1]
    city_rows = read_json(args.source / "municipios.json")
    state_pop, city_pop = read_populations(args.source / "pop2026.ods")
    states = {}
    municipalities = {}
    for row in city_rows:
        geography = row.get("regiao-imediata") or {}
        uf = (row.get("microrregiao") or {}).get("mesorregiao", {}).get("UF")
        uf = uf or geography.get("regiao-intermediaria", {}).get("UF")
        if not uf:
            raise ValueError(f"Missing IBGE state for {row['id']}")
        state_code = str(uf["id"])
        states[state_code] = {
            "code": state_code,
            "abbreviation": uf["sigla"],
            "name": uf["nome"],
            "population": state_pop[uf["nome"]],
        }
        city_code = str(row["id"])
        if city_code[:2] != state_code:
            raise ValueError(f"IBGE code and UF disagree for {city_code}")
        municipalities[city_code] = {
            "code": city_code, "name": row["nome"], "population": city_pop.get(city_code)
        }

    assert len(states) == 27
    assert len(municipalities) == 5571
    assert sum(row["population"] for row in states.values()) == state_pop["Brasil"]
    assert all(row["population"] is not None for row in municipalities.values())
    for code, expected in [("BR", set(states))] + [
        (state, {city for city in municipalities if city.startswith(state)}) for state in states
    ]:
        features = read_json(args.source / f"v4-{code}.json")["features"]
        shapes = sorted(shape(feature) for feature in features)
        assert {row[0] for row in shapes} == expected, code
        assert len(shapes) == len(expected), code
        write_json(repo / f"public/analytics-geography/{code}.json", shapes)

    write_json(repo / "src/lib/analytics/geography-ibge.json", {
        "brazil": state_pop["Brasil"],
        "states": dict(sorted(states.items())),
        "municipalities": dict(sorted(municipalities.items())),
    })


if __name__ == "__main__":
    main()
