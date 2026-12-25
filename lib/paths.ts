/** Direcciones de las pantallas de un evento: las del público (/directo) o las del equipo (/e). */
export const paths = (id: string, pub = false) => {
  const base = pub ? `/directo/${id}` : `/e/${id}`;
  return {
    home: base,
    heat: (hid: string) => `${base}/s/${hid}`,
    category: (cid: string) => (pub ? `${base}/resultados?cat=${cid}` : `${base}/c/${cid}`),
    schedule: pub ? `${base}/horario` : `${base}/cronograma`,
  };
};
