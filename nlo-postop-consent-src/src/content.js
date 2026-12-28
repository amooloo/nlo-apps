/* Every word that prints, in English and Spanish. This is the one place to edit wording.
   A Spanish list is matched to the English one line by line; where Spanish is missing the English prints. */
var PC_TEXT = {
 "sectionPostop": {
  "en": "Post-Op Instructions",
  "es": "Instrucciones Post-Op"
 },
 "sectionConsent": {
  "en": "Risks & Acknowledgments",
  "es": "Riesgos y Reconocimientos"
 },
 "sectionAuth": {
  "en": "Authorizations",
  "es": "Autorizaciones"
 },
 "ackPostop": {
  "en": "Please call our office at (352) 332-7466 if you have any questions or concerns about your post-operative care.",
  "es": "Por favor llame a nuestra oficina al (352) 332-7466 si tiene preguntas o inquietudes sobre su cuidado post-operatorio."
 },
 "ackConsent": {
  "en": "By signing below, the patient and/or responsible party confirms they have read, understood, and had the opportunity to ask questions about all risks, benefits, and alternatives, and voluntarily consents to treatment.",
  "es": "Al firmar abajo, el paciente y/o responsable confirma haber leído, entendido y tenido la oportunidad de hacer preguntas sobre todos los riesgos, beneficios y alternativas, y consiente voluntariamente al tratamiento."
 },
 "ackPhoto": {
  "en": "Optional authorizations (marketing, research) are not required for treatment and may be revoked in writing at any time.",
  "es": "Las autorizaciones opcionales (marketing, investigación) no son requeridas para el tratamiento y pueden ser revocadas por escrito en cualquier momento."
 },
 "sigOrthodontist": {
  "en": "Orthodontist Signature & Date",
  "es": "Firma del Ortodoncista y Fecha"
 },
 "sigStaff": {
  "en": "Staff Signature & Date",
  "es": "Firma del Personal y Fecha"
 },
 "sigPatient": {
  "en": "Patient / Responsible Party Signature & Date",
  "es": "Firma del Paciente / Responsable y Fecha"
 },
 "chartTitle": {
  "rpe": {
   "en": "RPE Activation Tracker",
   "es": "Seguimiento de Activación del RPE"
  },
  "mse": {
   "en": "MSE Activation Tracker",
   "es": "Seguimiento de Activación del MSE"
  },
  "marpe": {
   "en": "MARPE Activation Tracker (Tiger Screw / H-Screw)",
   "es": "Seguimiento de Activación del MARPE (Tornillo Tiger / H)"
  }
 },
 "chartHelp": {
  "en": "Mark off each turn as you complete it. Bring this sheet to your follow-up appointment.",
  "es": "Marque cada giro al completarlo. Traiga esta hoja a su cita de seguimiento."
 },
 "day": {
  "en": "Day",
  "es": "Día"
 },
 "dayNames": {
  "en": [
   "Sun",
   "Mon",
   "Tue",
   "Wed",
   "Thu",
   "Fri",
   "Sat"
  ],
  "es": [
   "Dom",
   "Lun",
   "Mar",
   "Mié",
   "Jue",
   "Vie",
   "Sáb"
  ]
 }
};
var PC_DOCS = [
 {
  "id": "postop-braces",
  "kind": "postop",
  "name": {
   "en": "Braces — General",
   "es": "Brackets — Generales"
  },
  "blurb": "New patient day-1 care, soreness, eating & hygiene.",
  "title": {
   "en": "Post-Op: Braces — General Instructions",
   "es": "Post-Op: Brackets — Instrucciones Generales"
  },
  "sub": {
   "en": "For new brace placements and routine adjustments.",
   "es": "Para colocación de brackets nuevos y ajustes de rutina."
  },
  "section": "Instructions",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Visit Type",
     "es": "Tipo de Visita"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "New Bond",
     "Adjustment Wire",
     "Bond Repair"
    ]
   },
   {
    "label": {
     "en": "Next Appointment",
     "es": "Próxima Cita"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Clinician",
     "es": "Clínico"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "Dr. Akhavan"
   }
  ],
  "cue": "Review with Patient",
  "items": {
   "en": [
    "<strong>Soreness:</strong> Normal 3–5 days. Ibuprofen or acetaminophen as directed. Warm saltwater rinses (½ tsp / 8 oz, 3×/day).",
    "<strong>Foods to avoid:</strong> Hard, crunchy, sticky, chewy. Ice, hard candy, nuts, popcorn, bagels, pizza crust, gum, caramel, taffy. Cut apples and carrots into small pieces.",
    "<strong>Oral hygiene:</strong> Brush after every meal. Floss nightly with threaders or ortho picks. Fluoride rinse recommended.",
    "<strong>Wax:</strong> Roll a pea-size piece, dry the area, press over offending bracket or wire.",
    "<strong>Poking wire:</strong> Press flat with a pencil eraser. If persistent, call to schedule a wire trim.",
    "<strong>Loose bracket:</strong> Do not remove. Call to schedule a repair.",
    "<strong>Elastics:</strong> Wear 22+ hrs/day. Remove only to eat and brush.",
    "<strong>Sports:</strong> Orthodontic mouthguard required for all contact sports."
   ],
   "es": [
    "<strong>Molestia:</strong> Normal por 3–5 días. Ibuprofeno o acetaminofén según indicado. Enjuagues con agua salada tibia (½ cdita / 8 oz, 3×/día).",
    "<strong>Alimentos a evitar:</strong> Duros, crujientes, pegajosos, chiclosos. Hielo, dulces duros, nueces, palomitas, bagels, corteza de pizza, chicle, caramelo, taffy. Corte manzanas y zanahorias en pedacitos pequeños.",
    "<strong>Higiene oral:</strong> Cepillarse después de cada comida. Usar hilo dental cada noche con enhebradores o picks ortodónticos. Se recomienda enjuague de flúor.",
    "<strong>Cera:</strong> Enrolle un pedacito del tamaño de un guisante, seque el área, presione sobre el bracket o alambre molesto.",
    "<strong>Alambre punzante:</strong> Aplaste con la goma de un lápiz. Si persiste, llame para programar un recorte.",
    "<strong>Bracket suelto:</strong> No lo retire. Llame para programar una reparación.",
    "<strong>Elásticos:</strong> Use 22+ horas/día. Retire solo para comer y cepillarse.",
    "<strong>Deportes:</strong> Protector bucal ortodóntico requerido para todos los deportes de contacto."
   ]
  }
 },
 {
  "id": "postop-bond",
  "kind": "postop",
  "name": {
   "en": "Bonding / Debond",
   "es": "Adhesión / Retiro"
  },
  "blurb": "After bracket bonding or appliance removal.",
  "title": {
   "en": "Post-Op: Bonding / Debond",
   "es": "Post-Op: Adhesión / Retiro de Brackets"
  },
  "sub": {
   "en": "After bracket bonding or full debond.",
   "es": "Después de la adhesión de brackets o el retiro completo."
  },
  "section": "Instructions",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Visit Type",
     "es": "Tipo de Visita"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Full Bond",
     "Partial Bond",
     "Debond — Full",
     "Rebond Single Bracket"
    ]
   },
   {
    "label": {
     "en": "Retainer Dispensed"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "N/A",
     "Vivera",
     "Hawley",
     "Essix",
     "Fixed Bonded"
    ]
   },
   {
    "label": {
     "en": "Follow-up Date",
     "es": "Fecha de Seguimiento"
    },
    "group": "Patient Information",
    "type": "date"
   }
  ],
  "cue": "Review with Patient",
  "items": {
   "en": [
    "<strong>Bond day:</strong> No eating × 1 hr. No hard, crunchy, or sticky foods × 24 hrs to allow adhesive cure.",
    "<strong>Sensitivity:</strong> Mild tooth sensitivity is normal 1–2 days post-bonding.",
    "<strong>After debond:</strong> Teeth may feel slightly rough — resolves within weeks.",
    "<strong>White spots:</strong> Decalcification after debond requires daily fluoride rinse and GP follow-up.",
    "<strong>Retainers:</strong> Begin wearing immediately. Do not sleep without retainer the first night.",
    "<strong>Post-debond sensitivity:</strong> Teeth may feel loose or sensitive for 2–4 weeks — normal as PDL adapts."
   ],
   "es": [
    "<strong>Día de adhesión:</strong> No comer × 1 hr. Nada duro, crujiente o pegajoso × 24 hrs para que el adhesivo cure.",
    "<strong>Sensibilidad:</strong> Sensibilidad dental leve es normal 1–2 días después de la adhesión.",
    "<strong>Después del retiro:</strong> Los dientes pueden sentirse ligeramente ásperos — se resuelve en semanas.",
    "<strong>Manchas blancas:</strong> Descalcificación después del retiro requiere enjuague diario de flúor y seguimiento con el dentista general.",
    "<strong>Retenedores:</strong> Comience a usarlos inmediatamente. No duerma sin retenedor la primera noche.",
    "<strong>Sensibilidad post-retiro:</strong> Los dientes pueden sentirse flojos o sensibles 2–4 semanas — normal mientras el ligamento periodontal se adapta."
   ]
  }
 },
 {
  "id": "postop-expander",
  "kind": "postop",
  "name": {
   "en": "Expander Placement",
   "es": "Colocación de Expansor"
  },
  "blurb": "Activation, hygiene, and what to expect.",
  "title": {
   "en": "Post-Op: Expander Placement",
   "es": "Post-Op: Colocación de Expansor"
  },
  "sub": {
   "en": "RPE or Schwarz appliance instructions.",
   "es": "Instrucciones para RPE o aparato Schwarz."
  },
  "chart": "rpe",
  "section": "Instructions",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Appliance Type",
     "es": "Tipo de Aparato"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Hyrax RPE",
     "Haas RPE",
     "Schwarz Plate",
     "Lower Schwarz"
    ]
   },
   {
    "label": {
     "en": "Activation",
     "es": "Activación"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "1 turn/day",
     "2 turns/day",
     "Every other day"
    ]
   },
   {
    "label": {
     "en": "Follow-up",
     "es": "Seguimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Activation Days",
     "es": "Días de Activación"
    },
    "group": "Patient Information",
    "type": "number",
    "placeholder": "e.g. 28",
    "role": "days"
   },
   {
    "label": {
     "en": "Turns per Day",
     "es": "Giros por Día"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "1 turn / day",
     "2 turns / day",
     "3 turns / day"
    ],
    "role": "turns",
    "values": [
     1,
     2,
     3
    ]
   },
   {
    "label": {
     "en": "Total Turns",
     "es": "Total de Giros"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "auto-calculated",
    "role": "total"
   }
  ],
  "cue": "Review with Patient",
  "items": {
   "en": [
    "<strong>Activation:</strong> Insert key, turn toward back of mouth in direction of arrow. One full turn = one activation. Do NOT double-turn unless instructed.",
    "<strong>Speech:</strong> Temporary lisp normal 1–2 weeks. Practice reading aloud.",
    "<strong>Soreness/pressure:</strong> Expected after activation — palate, nose, front teeth. OTC pain relief.",
    "<strong>Diastema:</strong> A gap between front teeth is expected and closes naturally after expansion.",
    "<strong>Eating:</strong> Soft foods × 1–2 days post-placement. No hard or sticky foods throughout treatment.",
    "<strong>Hygiene:</strong> Rinse after every meal. Water flosser to clear food. Brush twice daily.",
    "<strong>Loose expander:</strong> Do not activate. Call office immediately."
   ],
   "es": [
    "<strong>Activación:</strong> Inserte la llave, gire hacia atrás de la boca en la dirección de la flecha. Una vuelta completa = una activación. NO haga doble vuelta a menos que se le indique.",
    "<strong>Habla:</strong> Ceceo temporal normal por 1–2 semanas. Practique leyendo en voz alta.",
    "<strong>Molestia / presión:</strong> Esperada después de la activación — paladar, nariz, dientes frontales. Analgésicos OTC.",
    "<strong>Diástema:</strong> Una separación entre los dientes frontales es esperada y se cierra naturalmente después de la expansión.",
    "<strong>Comer:</strong> Alimentos blandos × 1–2 días después de la colocación. Nada duro o pegajoso durante el tratamiento.",
    "<strong>Higiene:</strong> Enjuagar después de cada comida. Irrigador para limpiar comida. Cepillarse dos veces al día.",
    "<strong>Expansor suelto:</strong> No active. Llame a la oficina inmediatamente."
   ]
  }
 },
 {
  "id": "postop-func-frame",
  "kind": "postop",
  "name": {
   "en": "Func Appl — Framework",
   "es": "Apar Func — Marco"
  },
  "blurb": "MARA / Herbst delivery: framework only, RPE turning, acclimation phase.",
  "title": {
   "en": "Post-Op: Functional Appliance — Framework Delivery",
   "es": "Post-Op: Aparato Funcional — Entrega del Marco"
  },
  "sub": {
   "en": "For MARA, Herbst, and similar fixed Class II appliances. Given at the cementation visit (Visit 2). Framework only — arms / elbows / pistons are NOT connected today.",
   "es": "Para MARA, Herbst y aparatos fijos similares de Clase II. Entregado en la visita de cementación (Visita 2). Solo el marco — los brazos / codos / pistones NO están conectados hoy."
  },
  "section": "Framework-Only Instructions",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Appliance",
     "es": "Aparato"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "MARA (with RPE)",
     "Herbst Smith Type I",
     "Herbst Smith Type II",
     "Herbst — Protraction",
     "Other Fixed Functional"
    ]
   },
   {
    "label": {
     "en": "RPE Turn Total",
     "es": "Total de Giros del RPE"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "e.g. 10–14 (MARA) · up to 21 (Herbst)"
   },
   {
    "label": {
     "en": "Next Visit (Arms / Elbows On)",
     "es": "Próxima Visita (Brazos)"
    },
    "group": "Patient Information",
    "type": "date",
    "placeholder": "~1 month"
   }
  ],
  "cue": "Review with Patient",
  "note": {
   "en": "<strong>What was done today:</strong> The upper and lower components of your appliance were cemented to your back teeth. The connecting arms / elbows / pistons are NOT attached yet — that happens at your next visit (~1 month). For the next 4 weeks, you will wear the framework alone to get used to it. Your jaw will NOT be advanced during this acclimation period.",
   "es": "<strong>Lo que se hizo hoy:</strong> Los componentes superior e inferior de su aparato fueron cementados en sus dientes posteriores. Los brazos / codos / pistones de conexión NO están unidos aún — eso ocurre en su próxima visita (~1 mes). Durante las próximas 4 semanas usará el marco solo para acostumbrarse. Su mandíbula NO será avanzada durante este período de aclimatación."
  },
  "items": {
   "en": [
    "<strong>Soreness:</strong> Cheek, lip, tongue, and tooth tenderness expected for 3–5 days. Ibuprofen 200–400 mg q6–8h with food OR acetaminophen 500–650 mg q6h. Warm saltwater rinses (½ tsp / 8 oz) 3–4×/day.",
    "<strong>Wax for irritation:</strong> Roll a pea-size piece, dry the area, press over rubbing component. Rinse with saltwater after meals.",
    "<strong>Speech:</strong> A temporary lisp or muffled speech is common for 1–2 weeks. Read aloud daily — your tongue will adapt.",
    "<strong>Eating — first 3–5 days:</strong> Soft foods only — pasta, eggs, yogurt, smoothies, mashed potatoes, soup. Cut everything small.",
    "<strong>Permanent diet rules:</strong> No hard, crunchy, sticky, or chewy foods for the duration of treatment. No ice, gum, caramel, taffy, hard candy, popcorn, nuts, hard bread, or whole apples / carrots. These will dislodge or break the appliance.",
    "<strong>Hygiene is critical:</strong> Brush 2×/day with care around bands, arms, and welds. Use a water flosser daily. Fluoride rinse nightly. Plaque under bands causes decay.",
    "<strong>RPE turning (if applicable):</strong> If your appliance includes an expander (RPE), begin home turning tonight — 1 turn per night before bed. Total turns: 10–14 (MARA) or up to 21 (Herbst), as instructed by Dr. Akhavan. A midline gap between the upper front teeth is expected and is a good sign. Do NOT exceed the prescribed total.",
    "<strong>Sports / mouthguards:</strong> Use a soft orthodontic mouthguard for contact sports.",
    "<strong>What is NOT happening yet:</strong> Your jaw is not being repositioned during this acclimation phase. The \"Class II correction\" begins at your next visit when the arms / elbows / pistons are connected.",
    "<strong>Loose / broken appliance:</strong> Do NOT pull, twist, or remove. Stop activation if turning. Take a photo and call the office same day.",
    "<strong>Sharp poke / tissue cut:</strong> Cover with wax immediately. If unable to relieve, call for a same-day adjustment.",
    "<strong>Call the office if:</strong> Severe pain not relieved by OTC after 48 hrs · unable to close mouth · inability to eat after 5 days · loose component · fever &gt; 101°F or pus.",
    "<strong>Next visit (~1 month):</strong> Dr. Akhavan will connect the arms / elbows / pistons. You will receive a new instruction sheet at that visit covering the activation phase, including the limited-opening rule that becomes important once the arms are attached."
   ],
   "es": [
    "<strong>Molestia:</strong> Sensibilidad de mejilla, labio, lengua y dientes esperada por 3–5 días. Ibuprofeno 200–400 mg cada 6–8 hrs con comida O acetaminofén 500–650 mg cada 6 hrs. Enjuagues de agua salada tibia (½ cdita / 8 oz) 3–4×/día.",
    "<strong>Cera para irritación:</strong> Enrolle un pedacito del tamaño de un guisante, seque el área, presione sobre el componente que roza. Enjuague con agua salada después de comidas.",
    "<strong>Habla:</strong> Ceceo o habla amortiguada temporal es común por 1–2 semanas. Lea en voz alta diariamente — su lengua se adaptará.",
    "<strong>Comer — primeros 3–5 días:</strong> Solo alimentos blandos — pasta, huevos, yogur, batidos, puré de papas, sopa. Corte todo en pedacitos pequeños.",
    "<strong>Reglas permanentes de dieta:</strong> Nada duro, crujiente, pegajoso o chicloso durante el tratamiento. No hielo, chicle, caramelo, taffy, dulces duros, palomitas, nueces, pan duro, manzanas o zanahorias enteras. Estos despegarán o romperán el aparato.",
    "<strong>La higiene es crítica:</strong> Cepille 2×/día con cuidado alrededor de bandas, brazos y soldaduras. Use irrigador diariamente. Enjuague de flúor cada noche. La placa bajo las bandas causa caries.",
    "<strong>Activación del RPE (si aplica):</strong> Si su aparato incluye expansor (RPE), comience a girar en casa esta noche — 1 giro por noche antes de dormir. Total de giros: 10–14 (MARA) o hasta 21 (Herbst), según indicado por el Dr. Akhavan. Una separación en el medio entre los dientes frontales superiores es esperada y es buena señal. NO exceda el total recetado.",
    "<strong>Deportes / protectores bucales:</strong> Use un protector bucal ortodóntico suave para deportes de contacto.",
    "<strong>Lo que NO está pasando aún:</strong> Su mandíbula no está siendo reposicionada durante esta fase de aclimatación. La \"corrección Clase II\" comienza en su próxima visita cuando los brazos / codos / pistones se conecten.",
    "<strong>Aparato suelto / roto:</strong> NO jale, retuerza o retire. Detenga la activación si está girando. Tome una foto y llame a la oficina el mismo día.",
    "<strong>Punzada aguda / corte de tejido:</strong> Cubra con cera inmediatamente. Si no logra alivio, llame para un ajuste el mismo día.",
    "<strong>Llame a la oficina si:</strong> Dolor severo no aliviado por OTC después de 48 hrs · no puede cerrar la boca · incapacidad para comer después de 5 días · componente suelto · fiebre &gt; 101°F o pus.",
    "<strong>Próxima visita (~1 mes):</strong> El Dr. Akhavan conectará los brazos / codos / pistones. Recibirá una nueva hoja de instrucciones en esa visita cubriendo la fase de activación, incluyendo la regla de apertura limitada que se vuelve importante una vez que los brazos están conectados."
   ]
  }
 },
 {
  "id": "postop-func-arms",
  "kind": "postop",
  "name": {
   "en": "Func Appl — Activation",
   "es": "Apar Func — Activación"
  },
  "blurb": "MARA / Herbst arm connection: jaw posturing, limited opening rule.",
  "title": {
   "en": "Post-Op: Functional Appliance — Activation",
   "es": "Post-Op: Aparato Funcional — Activación"
  },
  "sub": {
   "en": "For MARA, Herbst, and similar fixed Class II appliances. Given at the activation visit (~1 month after framework delivery). Arms / elbows / pistons are now connected — jaw posturing begins.",
   "es": "Para MARA, Herbst y aparatos fijos similares de Clase II. Entregado en la visita de activación (~1 mes después de la entrega del marco). Los brazos / codos / pistones ya están conectados — comienza la postura mandibular."
  },
  "section": "Activation Phase Instructions",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Appliance",
     "es": "Aparato"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "MARA (elbows connected)",
     "Herbst Smith Type I (pistons connected)",
     "Herbst Smith Type II (pistons connected)",
     "Other Fixed Functional"
    ]
   },
   {
    "label": {
     "en": "Shims Added Today",
     "es": "Cuñas Añadidas Hoy"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "e.g. 0 · 1 · 2 mm"
   },
   {
    "label": {
     "en": "Next Activation Visit",
     "es": "Próxima Visita de Activación"
    },
    "group": "Patient Information",
    "type": "date",
    "placeholder": "~3 months"
   }
  ],
  "cue": "Review with Patient",
  "note": {
   "en": "<strong>What changed today:</strong> The connecting arms / elbows / pistons are now attached. Your lower jaw is being held in a forward-postured position — this is when the actual Class II correction begins. Your bite will feel different. This is the appliance working.",
   "es": "<strong>Lo que cambió hoy:</strong> Los brazos / codos / pistones de conexión ahora están unidos. Su mandíbula inferior está siendo mantenida en una posición adelantada — aquí es cuando la corrección Clase II realmente comienza. Su mordida se sentirá diferente. Esto es el aparato funcionando."
  },
  "items": {
   "en": [
    "<strong>Bite changes are normal:</strong> Your bite will feel \"off\" the first 1–2 weeks as your jaw adapts to the forward posture. Some pressure on the front teeth and TMJ area is expected.",
    "<strong>LIMITED OPENING RULE (CRITICAL):</strong> Do NOT open your mouth wide. The arms / elbows can disengage if you open too far — they may slip out of position or become bent. Practice opening just enough to fit two finger-widths between your front teeth. Yawning, biting into thick sandwiches, or wide laughter are common ways the arms slip out.",
    "<strong>If an arm slips out:</strong> Do NOT try to push it back in yourself. Cover any sharp end with wax and call the office for a same-day or next-day adjustment.",
    "<strong>Soreness from activation:</strong> Mild jaw, tooth, and TMJ soreness for 3–5 days after each activation visit. Ibuprofen or acetaminophen as before. Warm saltwater rinses help.",
    "<strong>Speech:</strong> Speech changes again briefly when arms are first attached — clears in days to a week. Read aloud.",
    "<strong>Eating:</strong> Continue all the food restrictions from the framework phase — no hard, crunchy, sticky, or chewy foods. Cut food into small pieces. Avoid biting forcefully into anything.",
    "<strong>Hygiene:</strong> Continue thorough brushing 2×/day around bands, arms, and welds. Water flosser is essential. Fluoride rinse nightly.",
    "<strong>Wax for irritation:</strong> Cheek or lip rubbing is common when arms are first attached. Wax over offending components. Saltwater rinses 3–4×/day to keep tissue healthy. Persistent ulcers — call the office.",
    "<strong>Activation visits:</strong> Routine activation visits are every ~3 months. Dr. Akhavan adds shims at each visit to progressively advance the jaw further. Do not skip these.",
    "<strong>Total treatment time:</strong> 9–12 months total (longer in some cases — up to 18 months for Class II Division 2 or deep bite cases).",
    "<strong>Sports:</strong> Continue using a soft orthodontic mouthguard for contact sports.",
    "<strong>Call the office if:</strong> An arm or piston slips out · severe pain unrelieved by OTC after 48 hrs · cannot close your mouth · ulcer or sore that does not heal · loose band or component · fever &gt; 101°F or pus."
   ],
   "es": [
    "<strong>Cambios en la mordida son normales:</strong> Su mordida se sentirá \"rara\" las primeras 1–2 semanas mientras su mandíbula se adapta a la postura adelantada. Algo de presión en los dientes frontales y en el área de la ATM es esperado.",
    "<strong>REGLA DE APERTURA LIMITADA (CRÍTICO):</strong> NO abra mucho la boca. Los brazos / codos pueden desengancharse si abre demasiado — pueden salirse de su posición o doblarse. Practique abrir solo lo suficiente para meter dos dedos entre los dientes frontales. Bostezar, morder sándwiches gruesos, o reír ampliamente son maneras comunes de que los brazos se salgan.",
    "<strong>Si un brazo se sale:</strong> NO trate de empujarlo de vuelta usted mismo. Cubra cualquier extremo afilado con cera y llame a la oficina para un ajuste el mismo día o al siguiente.",
    "<strong>Molestia por la activación:</strong> Sensibilidad leve en mandíbula, dientes y ATM por 3–5 días después de cada visita de activación. Ibuprofeno o acetaminofén como antes. Enjuagues de agua salada tibia ayudan.",
    "<strong>Habla:</strong> El habla cambia brevemente otra vez cuando los brazos se conectan por primera vez — se aclara en días o una semana. Lea en voz alta.",
    "<strong>Comer:</strong> Continúe todas las restricciones de comida de la fase del marco — nada duro, crujiente, pegajoso o chicloso. Corte la comida en pedacitos pequeños. Evite morder con fuerza.",
    "<strong>Higiene:</strong> Continúe el cepillado meticuloso 2×/día alrededor de bandas, brazos y soldaduras. El irrigador es esencial. Enjuague de flúor cada noche.",
    "<strong>Cera para irritación:</strong> Roce de mejilla o labio es común cuando los brazos se conectan por primera vez. Cera sobre componentes molestos. Enjuagues de agua salada 3–4×/día para mantener el tejido sano. Úlceras persistentes — llame a la oficina.",
    "<strong>Visitas de activación:</strong> Las visitas de activación de rutina son cada ~3 meses. El Dr. Akhavan agrega cuñas en cada visita para avanzar progresivamente la mandíbula. No las salte.",
    "<strong>Tiempo total de tratamiento:</strong> 9–12 meses en total (más en algunos casos — hasta 18 meses para Clase II División 2 o casos de mordida profunda).",
    "<strong>Deportes:</strong> Continúe usando un protector bucal ortodóntico suave para deportes de contacto.",
    "<strong>Llame a la oficina si:</strong> Un brazo o pistón se sale · dolor severo no aliviado por OTC después de 48 hrs · no puede cerrar la boca · úlcera o llaga que no sana · banda o componente suelto · fiebre &gt; 101°F o pus."
   ]
  }
 },
 {
  "id": "postop-mse",
  "kind": "postop",
  "name": {
   "en": "MSE Delivery & Activation",
   "es": "MSE — Entrega y Activación"
  },
  "blurb": "TADs placed in-office; daily turning protocol.",
  "title": {
   "en": "Post-Op: MSE Delivery & Activation",
   "es": "Post-Op: MSE — Entrega y Activación"
  },
  "sub": {
   "en": "For Maxillary Skeletal Expander — TADs placed in-office with the appliance as a surgical guide.",
   "es": "Para Expansor Esquelético Maxilar — TADs colocados en la oficina con el aparato como guía quirúrgica."
  },
  "chart": "mse",
  "section": "Instructions",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Activation Schedule",
     "es": "Cronograma de Activación"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "1 turn / day",
     "2 turns / day",
     "Per Dr"
    ]
   },
   {
    "label": {
     "en": "Goal Expansion (mm)",
     "es": "Expansión Objetivo (mm)"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "e.g. 8 mm"
   },
   {
    "label": {
     "en": "Follow-up",
     "es": "Seguimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Activation Days",
     "es": "Días de Activación"
    },
    "group": "Patient Information",
    "type": "number",
    "placeholder": "e.g. 30",
    "role": "days"
   },
   {
    "label": {
     "en": "Turns per Day",
     "es": "Giros por Día"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "1 turn / day",
     "2 turns / day"
    ],
    "role": "turns",
    "values": [
     1,
     2
    ]
   },
   {
    "label": {
     "en": "Total Turns",
     "es": "Total de Giros"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "auto-calculated",
    "role": "total"
   }
  ],
  "cue": "Review with Patient",
  "note": {
   "en": "<strong>About MSE:</strong> The MSE is a palatal expander anchored to your upper teeth and to two miniscrews (TADs) placed in your palate today. The appliance and TADs work together to widen your upper jaw skeletally. A midline gap (diastema) between the upper front teeth is expected and is a positive sign that the suture is opening — it closes naturally during the consolidation phase.",
   "es": "<strong>Sobre el MSE:</strong> El MSE es un expansor palatino anclado a sus dientes superiores y a dos miniscrews (TADs) colocados en su paladar hoy. El aparato y los TADs trabajan juntos para ensanchar su mandíbula superior esqueléticamente. Una separación en el medio (diástema) entre los dientes frontales superiores es esperada y es señal positiva de que la sutura se está abriendo — se cierra naturalmente durante la fase de consolidación."
  },
  "items": {
   "en": [
    "<strong>First 24–48 hours after TAD placement:</strong> Mild palatal soreness and pressure are expected. Ice externally (20 min on / off) for the first 24 hrs if needed. OTC pain relief (ibuprofen 200–400 mg q6–8h with food, or acetaminophen 500–650 mg q6h) is sufficient. No food or hot liquids for 1 hour after placement.",
    "<strong>Activation — turning the key:</strong> 1 turn per day using the key provided (each full turn = 0.25 mm of expansion). Best done before bed with the patient lying back; a parent or partner should assist. Insert the key into the activation hole and push toward the back of the mouth until the next hole is visible. Remove carefully. Do NOT double-turn unless specifically instructed by Dr. Akhavan.",
    "<strong>Midline diastema is normal:</strong> A gap will appear between the upper front teeth as the suture opens — this is a good sign. The diastema closes naturally during the consolidation phase; do not try to close it artificially.",
    "<strong>Pressure &amp; sensation:</strong> Mild pressure or tingling in the face, nose, or front teeth after each turn is normal for the first few days. Reduces over time.",
    "<strong>TAD care &amp; oral hygiene:</strong> Brush gently around the appliance and TAD heads twice daily with a soft toothbrush. Use a water flosser or proxy brush to clear debris around the TADs. Chlorhexidine rinse (0.12%) 2×/day for the first 2 weeks if prescribed.",
    "<strong>Diet:</strong> Soft foods for the first 1–2 days. Avoid hard, sticky, or crunchy foods throughout treatment — they can dislodge the appliance.",
    "<strong>Speech:</strong> A temporary lisp is normal for 1–2 weeks. Reading aloud helps the tongue adapt.",
    "<strong>Stop turning &amp; call the office immediately if:</strong> a TAD feels loose · the appliance shifts or comes off a tooth · severe / persistent pain not relieved by OTC · nosebleeds that do not stop · the appliance hits the lower teeth when biting.",
    "<strong>Consolidation phase:</strong> Once the goal expansion is reached, activation stops but the appliance stays in for 6–9 months while the bone fills the expanded suture. Do not skip follow-up appointments during this phase — the appliance must remain stable until removal."
   ],
   "es": [
    "<strong>Primeras 24–48 horas después de la colocación del TAD:</strong> Sensibilidad palatina leve y presión son esperadas. Hielo externo (20 min puesto / quitado) las primeras 24 hrs si es necesario. Analgésicos OTC (ibuprofeno 200–400 mg cada 6–8 hrs con comida, o acetaminofén 500–650 mg cada 6 hrs) son suficientes. No comer ni líquidos calientes por 1 hora después de la colocación.",
    "<strong>Activación — girar la llave:</strong> 1 giro por día con la llave provista (cada giro completo = 0.25 mm de expansión). Mejor antes de dormir con el paciente acostado; un padre o pareja debe asistir. Inserte la llave en el orificio de activación y empuje hacia atrás de la boca hasta ver el siguiente orificio. Retire con cuidado. NO haga doble giro a menos que el Dr. Akhavan lo indique específicamente.",
    "<strong>Diástema en la línea media es normal:</strong> Aparecerá una separación entre los dientes frontales superiores conforme la sutura se abre — esto es buena señal. La diástema se cierra naturalmente durante la fase de consolidación; no trate de cerrarla artificialmente.",
    "<strong>Presión y sensación:</strong> Presión leve u hormigueo en la cara, nariz o dientes frontales después de cada giro es normal los primeros días. Disminuye con el tiempo.",
    "<strong>Cuidado del TAD e higiene oral:</strong> Cepille suavemente alrededor del aparato y las cabezas de los TADs dos veces al día con cepillo suave. Use irrigador o cepillo proxy para limpiar residuos alrededor de los TADs. Enjuague de clorhexidina (0.12%) 2×/día las primeras 2 semanas si está recetado.",
    "<strong>Dieta:</strong> Alimentos blandos los primeros 1–2 días. Evite alimentos duros, pegajosos o crujientes durante el tratamiento — pueden despegar el aparato.",
    "<strong>Habla:</strong> Un ceceo temporal es normal por 1–2 semanas. Leer en voz alta ayuda a la lengua a adaptarse.",
    "<strong>Detenga el giro y llame a la oficina inmediatamente si:</strong> un TAD se siente suelto · el aparato se mueve o se sale de un diente · dolor severo / persistente no aliviado por OTC · sangrados nasales que no paran · el aparato golpea los dientes inferiores al morder.",
    "<strong>Fase de consolidación:</strong> Una vez alcanzada la expansión objetivo, la activación se detiene pero el aparato permanece colocado por 6–9 meses mientras el hueso llena la sutura expandida. No salte las citas de seguimiento durante esta fase — el aparato debe permanecer estable hasta su retiro."
   ]
  }
 },
 {
  "id": "postop-marpe",
  "kind": "postop",
  "name": {
   "en": "MARPE Activation",
   "es": "MARPE — Activación"
  },
  "blurb": "Tiger Screw home activation; TADs placed by OS.",
  "title": {
   "en": "Post-Op: MARPE Activation",
   "es": "Post-Op: MARPE — Activación"
  },
  "sub": {
   "en": "For Mini-Implant Assisted Rapid Palatal Expander — TADs placed by oral surgeon / periodontist; NLO handles activation only.",
   "es": "Para Expansor Palatino Rápido Asistido por Mini-Implantes — TADs colocados por cirujano oral / periodoncista; NLO maneja solo la activación."
  },
  "chart": "marpe",
  "section": "Activation Instructions",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Visit Type",
     "es": "Tipo de Visita"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Visit B — Initial Activation",
     "Follow-up Activation"
    ]
   },
   {
    "label": {
     "en": "Initial In-Office Swings Done",
     "es": "Giros Iniciales en Oficina"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "e.g. 6 swings = 0.5 mm"
   },
   {
    "label": {
     "en": "Next Follow-Up",
     "es": "Próximo Seguimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Activation Days",
     "es": "Días de Activación"
    },
    "group": "Patient Information",
    "type": "number",
    "placeholder": "e.g. 30",
    "role": "days"
   },
   {
    "label": {
     "en": "Swings per Day",
     "es": "Giros por Día"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "1 swing / day",
     "2 swings / day",
     "3 swings / day",
     "1 swing every other day",
     "2 swings / week (very slow)"
    ],
    "role": "turns",
    "values": [
     1,
     2,
     3,
     "eod",
     "2wk"
    ],
    "printAs": {
     "4": "2 swings / week"
    }
   },
   {
    "label": {
     "en": "Total Swings",
     "es": "Total de Giros"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "auto-calculated",
    "role": "total"
   }
  ],
  "cue": "Review with Patient",
  "note": {
   "en": "<strong>About your MARPE:</strong> Your TADs were placed by your oral surgeon / periodontist. Today we performed the initial in-office activation of the appliance. The MARPE jackscrew (Tiger Screw / H-Screw) is different from a standard expander — each \"swing\" of the screw advances 1/12 mm. Your job at home is to continue activating on schedule until the goal is reached.",
   "es": "<strong>Sobre su MARPE:</strong> Sus TADs fueron colocados por su cirujano oral / periodoncista. Hoy realizamos la activación inicial en oficina del aparato. El tornillo del MARPE (Tiger Screw / H-Screw) es diferente a un expansor estándar — cada \"giro\" del tornillo avanza 1/12 mm. Su trabajo en casa es continuar activando según el horario hasta alcanzar el objetivo."
  },
  "items": {
   "en": [
    "<strong>Schedule:</strong> 1–2 swings per day at home, every day, starting today. Do NOT skip days. Each swing = 1/12 mm. 12 swings = 1 mm. 6 swings = 0.5 mm.",
    "<strong>Direction matters:</strong> The hex screw has a direction arrow — turn ONLY in the direction of the arrow. Use the dotted-surface pattern on the screw (1 dot, blank, 2 dots, blank, 3 dots, blank, then repeats) to confirm you are turning correctly. Wrong-direction turning becomes immediately obvious — if you see an unexpected pattern, stop and call the office.",
    "<strong>Use the correct wrench:</strong> Use only the Tiger Screw / H-Screw wrench provided — NOT a standard expander wrench.",
    "<strong>Tracking:</strong> Use the patient tracking chart provided. Each visible surface of the hex = 1 mm of expansion. Mark each surface as it becomes visible. 36 boxes = 6 mm = the manufacturer maximum.",
    "<strong>Visible scale rings:</strong> Etched rings on the large arm of the appliance — each visible ring = 2 mm of expansion. Use these as an independent visual check on your progress at every appointment.",
    "<strong>Midline diastema (the gap):</strong> A gap between the upper front teeth should appear within the first 2 weeks of home activation — this is a good sign that the palate is opening. The gap closes naturally later; do not try to close it.",
    "<strong>2-WEEK STOP RULE:</strong> If after 2 weeks of home activation NO midline diastema has appeared, STOP TURNING and call the office. Continuing to activate when the suture is not opening can damage the appliance or your TADs.",
    "<strong>Pressure &amp; sensation:</strong> Mild pressure in the palate, face, nose, and front teeth after each swing is normal. OTC pain relief if needed.",
    "<strong>Hygiene around the appliance:</strong> Brush gently around the appliance and TAD sites 2×/day with a soft toothbrush. Use a water flosser daily. Chlorhexidine rinse 2×/day for the first 2 weeks.",
    "<strong>Diet:</strong> No hard, sticky, or crunchy foods for the duration of treatment. They can dislodge the appliance.",
    "<strong>Stop activating &amp; call the office immediately if:</strong> a TAD becomes mobile · the appliance comes off a tooth · severe / persistent pain · the screw stops turning or feels jammed · no diastema after 2 weeks of home turning · the wrench feels different (could be wrong-direction turning).",
    "<strong>Endpoint:</strong> The manufacturer maximum is 6 mm (36 swings of expansion). Dr. Akhavan will tell you when to stop based on your specific case — the visible warning threads on the screw are the absolute hard stop.",
    "<strong>Follow-up cadence:</strong> Follow-ups are progressively spaced — 1 week after starting, then 2 weeks, then 3 weeks, then standard cadence. Closer early supervision is intentional; do not skip the early visits."
   ],
   "es": [
    "<strong>Cronograma:</strong> 1–2 giros por día en casa, cada día, comenzando hoy. NO salte días. Cada giro = 1/12 mm. 12 giros = 1 mm. 6 giros = 0.5 mm.",
    "<strong>La dirección importa:</strong> El tornillo hexagonal tiene una flecha de dirección — gire SOLO en la dirección de la flecha. Use el patrón de superficie con puntos del tornillo (1 punto, vacío, 2 puntos, vacío, 3 puntos, vacío, luego se repite) para confirmar que está girando correctamente. Girar en dirección equivocada se vuelve evidente inmediatamente — si ve un patrón inesperado, deténgase y llame a la oficina.",
    "<strong>Use la llave correcta:</strong> Use solamente la llave del Tiger Screw / H-Screw provista — NO una llave estándar de expansor.",
    "<strong>Seguimiento:</strong> Use la tabla de seguimiento del paciente provista. Cada superficie visible del hexágono = 1 mm de expansión. Marque cada superficie cuando se haga visible. 36 casillas = 6 mm = el máximo del fabricante.",
    "<strong>Anillos de escala visibles:</strong> Anillos grabados en el brazo grande del aparato — cada anillo visible = 2 mm de expansión. Úselos como verificación visual independiente de su progreso en cada cita.",
    "<strong>Diástema en la línea media (la separación):</strong> Una separación entre los dientes frontales superiores debe aparecer dentro de las primeras 2 semanas de activación en casa — esto es buena señal de que el paladar se está abriendo. La separación se cierra naturalmente después; no trate de cerrarla.",
    "<strong>REGLA DE PARO A LAS 2 SEMANAS:</strong> Si después de 2 semanas de activación en casa NO ha aparecido diástema en la línea media, DETENGA EL GIRO y llame a la oficina. Continuar activando cuando la sutura no se está abriendo puede dañar el aparato o sus TADs.",
    "<strong>Presión y sensación:</strong> Presión leve en el paladar, cara, nariz y dientes frontales después de cada giro es normal. Analgésicos OTC si es necesario.",
    "<strong>Higiene alrededor del aparato:</strong> Cepille suavemente alrededor del aparato y los sitios de los TADs 2×/día con cepillo suave. Use irrigador diariamente. Enjuague de clorhexidina 2×/día las primeras 2 semanas.",
    "<strong>Dieta:</strong> Nada de alimentos duros, pegajosos o crujientes durante el tratamiento. Pueden despegar el aparato.",
    "<strong>Detenga la activación y llame a la oficina inmediatamente si:</strong> un TAD se vuelve móvil · el aparato se sale de un diente · dolor severo / persistente · el tornillo deja de girar o se siente atascado · no hay diástema después de 2 semanas de giro en casa · la llave se siente diferente (podría ser giro en dirección equivocada).",
    "<strong>Punto final:</strong> El máximo del fabricante es 6 mm (36 giros de expansión). El Dr. Akhavan le dirá cuándo parar basado en su caso específico — los hilos de advertencia visibles en el tornillo son el límite físico absoluto.",
    "<strong>Cadencia de seguimiento:</strong> Los seguimientos están progresivamente espaciados — 1 semana después de empezar, luego 2 semanas, luego 3 semanas, luego cadencia estándar. La supervisión cercana temprana es intencional; no salte las visitas tempranas."
   ]
  },
  "slowSchedule": {
   "item": 0,
   "eod": {
    "en": "<strong>Schedule:</strong> 1 swing every other day at home. Each swing = 1/12 mm. 12 swings = 1 mm. 6 swings = 0.5 mm.",
    "es": "<strong>Cronograma:</strong> 1 giro cada dos días en casa. Cada giro = 1/12 mm. 12 giros = 1 mm. 6 giros = 0.5 mm."
   },
   "2wk": {
    "en": "<strong>Schedule:</strong> 2 swings per week at home. Each swing = 1/12 mm. 12 swings = 1 mm. 6 swings = 0.5 mm.",
    "es": "<strong>Cronograma:</strong> 2 giros por semana en casa. Cada giro = 1/12 mm. 12 giros = 1 mm. 6 giros = 0.5 mm."
   }
  },
  "trackerTip": "Once the suture has released or the gap has opened, switch to 1 swing every other day. 2 swings a week is the very slow pace."
 },
 {
  "id": "postop-gingivectomy",
  "kind": "postop",
  "name": {
   "en": "Gingivectomy",
   "es": "Gingivectomía"
  },
  "blurb": "Electrosurgery post-op instructions.",
  "title": {
   "en": "Post-Op: Gingivectomy w/ Electrosurgery",
   "es": "Post-Op: Gingivectomía con Electrocirugía"
  },
  "sub": {
   "en": "Complete all fields, review with patient, then print.",
   "es": "Complete todos los campos, revise con el paciente, luego imprima."
  },
  "section": "Post-Op Instructions",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Treating Clinician",
     "es": "Clínico Tratante"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "Dr. Akhavan"
   },
   {
    "label": {
     "en": "Procedure Site",
     "es": "Sitio del Procedimiento"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "e.g. #8, #9"
   },
   {
    "label": {
     "en": "Follow-up",
     "es": "Seguimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Procedure Notes / Medications",
     "es": "Notas del Procedimiento / Medicamentos"
    },
    "group": "Clinical Notes",
    "type": "textarea",
    "placeholder": "e.g. Chlorhexidine 0.12% 2×/day × 10 days",
    "wide": true
   },
   {
    "label": {
     "en": "Antibiotic",
     "es": "Antibiótico"
    },
    "group": "Clinical Notes",
    "type": "choice",
    "options": [
     "None",
     "Amox 500mg",
     "Other"
    ]
   },
   {
    "label": {
     "en": "Chlorhexidine",
     "es": "Clorhexidina"
    },
    "group": "Clinical Notes",
    "type": "choice",
    "options": [
     "Yes — 2×/day × 2 wks",
     "No"
    ]
   }
  ],
  "cue": "Review with Patient",
  "note": {
   "en": "<strong>Electrosurgery Note:</strong> Treated tissue will appear white, gray, or have a thin surface crust (eschar) for several days. This is normal — do NOT remove it. It sloughs naturally within 3–7 days.",
   "es": "<strong>Nota sobre Electrocirugía:</strong> El tejido tratado se verá blanco, gris, o tendrá una costra superficial delgada (escara) por varios días. Esto es normal — NO la remueva. Se desprende naturalmente entre 3–7 días."
  },
  "items": {
   "en": [
    "<strong>Bleeding:</strong> Minor oozing normal × 2–4 hrs. Firm gauze pressure 10–15 min if needed. Moistened tea bag helps. No straws, forceful spitting, or aggressive rinsing × 24 hrs. Bleeding &gt; 30 min that does not respond to pressure → call office.",
    "<strong>Pain:</strong> Ibuprofen 400–600 mg q6–8h with food OR acetaminophen 500–650 mg q6h (max 3 g / day). No aspirin. Ice (20 min on / off) × 24 hrs. Mild burning from electrosurgery for 1–2 days is expected.",
    "<strong>Swelling:</strong> Peaks 48–72 hrs. Elevate head. Ice × 24 hrs then warm compress. Resolves end of week 1.",
    "<strong>Hygiene:</strong> No brushing or flossing at site × 24 hrs. After 24 hrs: warm saltwater (½ tsp / 8 oz) 2–3×/day. Chlorhexidine if prescribed. Soft brush of surrounding teeth from day 2.",
    "<strong>Diet:</strong> Soft, cool-to-lukewarm × 3–5 days. No hard, crunchy, very hot, spicy, or acidic foods. No straws × 48 hrs.",
    "<strong>Activity:</strong> No strenuous exercise × 24–48 hrs. No smoking or tobacco × 72 hrs. No alcohol × 24 hrs or while on Rx.",
    "<strong>Medications:</strong> Complete full antibiotic course if prescribed.",
    "<strong>Healing timeline:</strong> Eschar sloughs days 3–7. Sensitivity 1–2 wks. Tissue remodeling 4–8 wks. Final result 3 mos.",
    "<strong>Call immediately if:</strong> Bleeding &gt; 30 min unrelieved by pressure · fever &gt; 101°F · pus or increasing swelling · difficulty swallowing or breathing · allergic reaction."
   ],
   "es": [
    "<strong>Sangrado:</strong> Supuración menor normal × 2–4 hrs. Presión firme con gasa 10–15 min si es necesario. Una bolsa de té húmeda ayuda. No popotes, escupir con fuerza, o enjuagues agresivos × 24 hrs. Sangrado &gt; 30 min que no responde a presión → llame a la oficina.",
    "<strong>Dolor:</strong> Ibuprofeno 400–600 mg cada 6–8 hrs con comida O acetaminofén 500–650 mg cada 6 hrs (máx 3 g / día). Sin aspirina. Hielo (20 min puesto / quitado) × 24 hrs. Ardor leve por electrocirugía por 1–2 días es esperado.",
    "<strong>Inflamación:</strong> Pico a las 48–72 hrs. Eleve la cabeza. Hielo × 24 hrs luego compresa tibia. Se resuelve al final de la semana 1.",
    "<strong>Higiene:</strong> Sin cepillado ni hilo en el sitio × 24 hrs. Después de 24 hrs: agua salada tibia (½ cdita / 8 oz) 2–3×/día. Clorhexidina si está recetada. Cepillo suave de dientes adyacentes desde el día 2.",
    "<strong>Dieta:</strong> Blanda, fría a tibia × 3–5 días. Nada duro, crujiente, muy caliente, picante o ácido. Sin popotes × 48 hrs.",
    "<strong>Actividad:</strong> Sin ejercicio extenuante × 24–48 hrs. Sin fumar o tabaco × 72 hrs. Sin alcohol × 24 hrs o mientras tome receta.",
    "<strong>Medicamentos:</strong> Complete el ciclo completo de antibiótico si fue recetado.",
    "<strong>Cronograma de cicatrización:</strong> La escara se desprende días 3–7. Sensibilidad 1–2 sem. Remodelación tisular 4–8 sem. Resultado final 3 meses.",
    "<strong>Llame inmediatamente si:</strong> Sangrado &gt; 30 min sin alivio con presión · fiebre &gt; 101°F · pus o aumento de inflamación · dificultad para tragar o respirar · reacción alérgica."
   ]
  }
 },
 {
  "id": "postop-aligner",
  "kind": "postop",
  "name": {
   "en": "Aligner Instructions",
   "es": "Instrucciones Alineadores"
  },
  "blurb": "Wear schedule, attachments, care.",
  "title": {
   "en": "Aligner Instructions",
   "es": "Instrucciones para Alineadores"
  },
  "sub": {
   "en": "For NLO Next Level Aligner, Invisalign, Angel Aligners, and Oliv patients.",
   "es": "Para pacientes de NLO Next Level Aligner, Invisalign, Angel Aligners y Oliv."
  },
  "section": "Instructions",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Starting Tray #",
     "es": "# de Bandeja Inicial"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "U1 / L1"
   },
   {
    "label": {
     "en": "Tray Change",
     "es": "Cambio de Bandeja"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Every 7 days",
     "Every 10 days",
     "Every 14 days"
    ]
   },
   {
    "label": {
     "en": "Next Appt",
     "es": "Próxima Cita"
    },
    "group": "Patient Information",
    "type": "date"
   }
  ],
  "cue": "Review with Patient",
  "items": {
   "en": [
    "<strong>Wear time:</strong> 22+ hrs/day. Remove only to eat, drink (except plain water), and brush/floss.",
    "<strong>Changing trays:</strong> On schedule, at night so soreness passes during sleep. Keep ALL previous trays.",
    "<strong>Attachments:</strong> Tooth-colored bumps are normal and necessary. Do not pick at them.",
    "<strong>Cleaning:</strong> Cool water rinse on removal. Gentle toothbrush — no toothpaste. Retainer Brite weekly.",
    "<strong>Hygiene:</strong> Brush AND floss before reinserting after meals. Food + aligner = cavities.",
    "<strong>No hot liquids:</strong> Warps the plastic. Room-temp water only with aligners in.",
    "<strong>Soreness:</strong> Normal 1–2 days each new tray. OTC pain relief.",
    "<strong>Lost or cracked tray:</strong> Call immediately. Wear previous tray. Do NOT skip ahead."
   ],
   "es": [
    "<strong>Tiempo de uso:</strong> 22+ horas/día. Retire solo para comer, beber (excepto agua simple), y cepillarse / usar hilo dental.",
    "<strong>Cambio de bandejas:</strong> En el horario indicado, en la noche para que la molestia pase mientras duerme. Conserve TODAS las bandejas anteriores.",
    "<strong>Attachments:</strong> Los pequeños relieves del color del diente son normales y necesarios. No los pique.",
    "<strong>Limpieza:</strong> Enjuague con agua fría al retirar. Cepillo suave — sin pasta dental. Retainer Brite semanal.",
    "<strong>Higiene:</strong> Cepille Y use hilo dental antes de reinsertar después de comidas. Comida + alineador = caries.",
    "<strong>Sin líquidos calientes:</strong> Deforma el plástico. Solo agua a temperatura ambiente con los alineadores puestos.",
    "<strong>Molestia:</strong> Normal 1–2 días con cada bandeja nueva. Analgésicos OTC.",
    "<strong>Bandeja perdida o agrietada:</strong> Llame inmediatamente. Use la bandeja anterior. NO se salte adelante."
   ]
  }
 },
 {
  "id": "postop-retainer",
  "kind": "postop",
  "name": {
   "en": "Retainer Instructions",
   "es": "Instrucciones Retenedor"
  },
  "blurb": "Wear, care, and what to do if lost.",
  "title": {
   "en": "Retainer Instructions",
   "es": "Instrucciones para Retenedor"
  },
  "sub": {
   "en": "Post-debond retention instructions.",
   "es": "Instrucciones de retención post-retiro de brackets."
  },
  "section": "Instructions",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Retainer Type",
     "es": "Tipo de Retenedor"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Vivera",
     "Hawley U&L",
     "Essix U&L",
     "Fixed Bonded Lower",
     "Combination"
    ]
   },
   {
    "label": {
     "en": "Wear Schedule",
     "es": "Horario de Uso"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Full-time × 3 mos, then nights",
     "Nights only",
     "As instructed"
    ]
   },
   {
    "label": {
     "en": "Follow-up",
     "es": "Seguimiento"
    },
    "group": "Patient Information",
    "type": "date"
   }
  ],
  "cue": "Review with Patient",
  "items": {
   "en": [
    "<strong>Wear as directed:</strong> Full-time × 3–6 months, then nights only forever. Teeth WILL shift without retainer.",
    "<strong>Cleaning:</strong> Cool water rinse. Gentle brush — no toothpaste. Retainer Brite weekly.",
    "<strong>Storage:</strong> Always in case. Never in napkin or pocket.",
    "<strong>Lost or broken:</strong> Call immediately. Wear previous aligner if available. Teeth shift quickly.",
    "<strong>Fixed retainer:</strong> Floss with threader nightly. If wire breaks, call right away.",
    "<strong>Tightness:</strong> Some tightness on reinsertion is normal. If it does not seat, call — do not force.",
    "<strong>Retention is forever:</strong> Lifelong commitment."
   ],
   "es": [
    "<strong>Use según indicado:</strong> Tiempo completo × 3–6 meses, luego solo de noche para siempre. Los dientes SE moverán sin retenedor.",
    "<strong>Limpieza:</strong> Enjuague con agua fría. Cepillo suave — sin pasta dental. Retainer Brite semanal.",
    "<strong>Almacenamiento:</strong> Siempre en su estuche. Nunca en una servilleta o bolsillo.",
    "<strong>Perdido o roto:</strong> Llame inmediatamente. Use el alineador anterior si lo tiene. Los dientes se mueven rápido.",
    "<strong>Retenedor fijo:</strong> Hilo dental con enhebrador cada noche. Si el alambre se rompe, llame de inmediato.",
    "<strong>Apriete:</strong> Algo de apretadez al reinsertar es normal. Si no asienta, llame — no lo fuerce.",
    "<strong>La retención es para siempre:</strong> Compromiso de por vida."
   ]
  }
 },
 {
  "id": "consent-braces",
  "kind": "consent",
  "name": {
   "en": "Braces Treatment",
   "es": "Tratamiento con Brackets"
  },
  "blurb": "Comprehensive consent: risks, compliance.",
  "title": {
   "en": "Informed Consent — Braces Treatment",
   "es": "Consentimiento Informado — Tratamiento con Brackets"
  },
  "sub": {
   "en": "Review all risks verbally with patient/RP, then print.",
   "es": "Revise todos los riesgos verbalmente con el paciente / responsable, luego imprima."
  },
  "section": "Risks & Acknowledgments",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Date of Birth",
     "es": "Fecha de Nacimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Relationship",
     "es": "Parentesco"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Self",
     "Parent",
     "Guardian",
     "Spouse"
    ]
   },
   {
    "label": {
     "en": "Tx Start Date",
     "es": "Fecha de Inicio Tx"
    },
    "group": "Patient Information",
    "type": "date"
   }
  ],
  "cue": "Review Verbally",
  "items": {
   "en": [
    "<strong>Root resorption:</strong> Orthodontic forces can shorten root length. Typically minor. Radiographic monitoring.",
    "<strong>Decalcification / cavities:</strong> Plaque around brackets causes permanent white spots. Preventable with hygiene.",
    "<strong>Periodontal disease:</strong> Must maintain gum health. Poor hygiene can necessitate stopping treatment.",
    "<strong>TMJ:</strong> Pre-existing TMJ disorders are not caused by ortho but symptoms may be noticed.",
    "<strong>Tissue changes:</strong> Gum and bone may change. Higher risk with existing recession or bone loss.",
    "<strong>Treatment duration:</strong> Estimate is a guideline. Poor compliance prolongs treatment.",
    "<strong>Relapse:</strong> Teeth shift if retainers not worn. Lifelong commitment. NLO not responsible for non-compliance relapse.",
    "<strong>Allergies:</strong> Patient/RP has disclosed all known allergies to metal, latex, or adhesives.",
    "<strong>No guarantees:</strong> Ortho aims to improve alignment and function. Results vary by individual.",
    "<strong>Right to withdraw:</strong> Patient may discontinue, but risks of incomplete treatment have been explained."
   ],
   "es": [
    "<strong>Resorción radicular:</strong> Las fuerzas ortodónticas pueden acortar la longitud de la raíz. Típicamente menor. Monitoreo radiográfico.",
    "<strong>Descalcificación / caries:</strong> La placa alrededor de los brackets causa manchas blancas permanentes. Prevenible con higiene.",
    "<strong>Enfermedad periodontal:</strong> Debe mantener la salud gingival. La mala higiene puede requerir detener el tratamiento.",
    "<strong>ATM:</strong> Trastornos preexistentes de la ATM no son causados por la ortodoncia, pero los síntomas pueden notarse.",
    "<strong>Cambios en tejidos:</strong> Encías y hueso pueden cambiar. Mayor riesgo con recesión o pérdida ósea existente.",
    "<strong>Duración del tratamiento:</strong> El estimado es una guía. La poca colaboración prolonga el tratamiento.",
    "<strong>Recidiva:</strong> Los dientes se mueven si no se usan los retenedores. Compromiso de por vida. NLO no es responsable de la recidiva por incumplimiento.",
    "<strong>Alergias:</strong> El paciente / responsable ha divulgado todas las alergias conocidas a metales, látex o adhesivos.",
    "<strong>Sin garantías:</strong> La ortodoncia busca mejorar la alineación y la función. Los resultados varían por individuo.",
    "<strong>Derecho a retirarse:</strong> El paciente puede descontinuar, pero los riesgos del tratamiento incompleto se han explicado."
   ]
  }
 },
 {
  "id": "consent-aligner",
  "kind": "consent",
  "name": {
   "en": "Clear Aligner Treatment",
   "es": "Tratamiento con Alineadores"
  },
  "blurb": "Aligner risks, attachments, obligations.",
  "title": {
   "en": "Informed Consent — Clear Aligner Treatment",
   "es": "Consentimiento Informado — Tratamiento con Alineadores"
  },
  "sub": {
   "en": "For NLO Next Level Aligner, Invisalign, Angel Aligners, and Oliv patients.",
   "es": "Para pacientes de NLO Next Level Aligner, Invisalign, Angel Aligners y Oliv."
  },
  "section": "Compliance Agreement & Risks",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Date of Birth",
     "es": "Fecha de Nacimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "System",
     "es": "Sistema"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "NLO Next Level Aligner",
     "Invisalign",
     "Angel Aligners",
     "Oliv"
    ]
   },
   {
    "label": {
     "en": "Tx Start Date",
     "es": "Fecha de Inicio Tx"
    },
    "group": "Patient Information",
    "type": "date"
   }
  ],
  "cue": "Review Verbally",
  "items": {
   "en": [
    "<strong>Wear time:</strong> Aligners must be worn ~20–22 hours/day, except to eat, drink, brush, and floss. Less wear time may result in prolonged treatment, non-tracking, suboptimal results, and instability of dental alignment and occlusion.",
    "<strong>Attachments:</strong> Small tooth-colored attachments and/or buttons will be bonded to many or even all teeth — including front teeth — to help move them properly. Attachments are usually placed on the first visit and may be added or removed later in treatment. They are an essential part of successful aligner treatment for most patients. They are discreet but not invisible. Refusing attachment placement on certain teeth WILL compromise final results. If treatment extends beyond the estimated time due to declining recommended attachments, additional fees may be incurred.",
    "<strong>Interproximal reduction (IPR):</strong> Reproximation / recontouring / enamel slenderizing — removal of 0.1–0.5 mm of enamel at dental contact points with a fine hand file, disk, or bur. Sometimes required to resolve crowding, facilitate tooth movement, or achieve desired bite changes. Not harmful to teeth and usually quick and painless. Declining IPR when recommended will lead to compromised results.",
    "<strong>Elastics:</strong> Elastics or \"rubber bands\" worn from upper to lower teeth may be prescribed to improve the bite. For optimal results they must be worn whenever aligners are in (~20 hrs/day) as instructed.",
    "<strong>Aligner care:</strong> Always store aligners in their case when not being worn to avoid loss. Repeated loss of multiple aligners may incur a per-aligner replacement fee. Always keep your three most recent previous aligners.",
    "<strong>Speech:</strong> Most patients normalize speech after the first week of aligner wear. There is an acclimation period during which aligners must be worn constantly despite a slight speech impediment so the tongue can retrain for proper articulation.",
    "<strong>Chewies:</strong> Use chewies / aligner seaters daily to keep treatment on track and ensure aligners seat fully on the teeth.",
    "<strong>Cavity / staining risk:</strong> Eating and drinking with aligners in can cause enamel decalcification and cavities. Remove aligners to eat and drink anything other than flat water; brush or rinse with water before re-inserting. Failing to do so will cause cavities and staining of aligners, attachments, and teeth.",
    "<strong>Appointments:</strong> Keep your scheduled appointments — this is the only way to ensure treatment is progressing as planned. Always wear your current aligner to your appointment.",
    "<strong>Aligner batches &amp; refinements:</strong> Aligners are made and given in batches. After the first batch, additional \"refinement\" aligners (possibly including fixed braces or settling elastics) may be necessary to detail the smile and bite. The treatment fee includes a defined number of batches / refinements; tooth movement beyond what can be achieved within those rounds may incur additional fees per the financial agreement.",
    "<strong>Possible need for traditional braces:</strong> Some tooth movements are not efficiently or predictably achieved with clear aligners. During treatment, a short course of fixed appliance therapy with elastics plus an occlusal adjustment may be offered to perfect tooth positions and bite. The patient may choose to proceed with a few months of braces or leave teeth in the best position the aligners achieved. If the switch to braces is due to poor compliance with required wear time, a fee may be incurred to cover materials and staff time.",
    "<strong>Gingival recession &amp; grafting:</strong> Gingival recession and the potential need for a gingival graft by a periodontist is a risk of all orthodontic treatment, but may be elevated with aligner wear, particularly in adults with thin gum tissues. Notify the office if you start to notice developing or worsening gum recession.",
    "<strong>Retention:</strong> At the end of orthodontic treatment, retainers must be worn as prescribed to maintain the new smile. Retention is for life — or as long as you want to keep your teeth in alignment. (See separate Retention &amp; Relapse consent.)",
    "<strong>General orthodontic risks:</strong> Same general risks as traditional braces — root resorption, decalcification, TMJ awareness, and relapse. Inadequate wear time remains the leading cause of unsatisfactory outcomes. Results vary by individual; no specific outcome is guaranteed."
   ],
   "es": [
    "<strong>Tiempo de uso:</strong> Los alineadores deben usarse ~20–22 horas/día, excepto para comer, beber, cepillarse y usar hilo dental. Menos tiempo de uso puede resultar en tratamiento prolongado, falta de seguimiento, resultados subóptimos e inestabilidad de la alineación dental y la oclusión.",
    "<strong>Attachments:</strong> Pequeños accesorios y/o botones del color del diente serán adheridos a muchos o incluso todos los dientes — incluyendo los frontales — para ayudar a moverlos correctamente. Los attachments se colocan usualmente en la primera visita y pueden agregarse o quitarse después. Son una parte esencial del tratamiento exitoso para la mayoría de los pacientes. Son discretos pero no invisibles. Rechazar la colocación de attachments en ciertos dientes COMPROMETERÁ los resultados finales. Si el tratamiento se extiende más allá del tiempo estimado por declinar los attachments recomendados, se pueden incurrir cargos adicionales.",
    "<strong>Reducción Interproximal (IPR):</strong> Reproximación / recontorneado / adelgazamiento de esmalte — remoción de 0.1–0.5 mm de esmalte en los puntos de contacto dental con una lima manual fina, disco o fresa. A veces requerida para resolver apiñamiento, facilitar el movimiento dental o lograr cambios deseados en la mordida. No es dañino para los dientes y usualmente es rápido e indoloro. Declinar el IPR cuando se recomienda llevará a resultados comprometidos.",
    "<strong>Elásticos:</strong> Pueden recetarse elásticos o \"ligas\" para usar de los dientes superiores a los inferiores para mejorar la mordida. Para resultados óptimos deben usarse siempre que los alineadores estén puestos (~20 hrs/día) según se indique.",
    "<strong>Cuidado del alineador:</strong> Siempre guarde los alineadores en su estuche cuando no los use para evitar perderlos. La pérdida repetida de múltiples alineadores puede resultar en cargo de reemplazo por alineador. Siempre conserve sus tres alineadores anteriores más recientes.",
    "<strong>Habla:</strong> La mayoría de los pacientes normalizan el habla después de la primera semana de uso. Hay un período de aclimatación durante el cual los alineadores deben usarse constantemente a pesar de un leve impedimento del habla para que la lengua se reentrene para la articulación correcta.",
    "<strong>Chewies:</strong> Use chewies / asentadores de alineadores diariamente para mantener el tratamiento en curso y asegurar que los alineadores se asienten completamente en los dientes.",
    "<strong>Riesgo de caries / manchas:</strong> Comer y beber con los alineadores puestos puede causar descalcificación del esmalte y caries. Retire los alineadores para comer y beber cualquier cosa excepto agua simple; cepille o enjuague con agua antes de reinsertar. No hacerlo causará caries y manchas en los alineadores, attachments y dientes.",
    "<strong>Citas:</strong> Mantenga sus citas programadas — esta es la única manera de asegurar que el tratamiento progrese según el plan. Siempre traiga o use el alineador actual a su cita.",
    "<strong>Lotes de alineadores y refinamientos:</strong> Los alineadores se hacen y se entregan en lotes. Después del primer lote, alineadores de \"refinamiento\" adicionales (posiblemente incluyendo brackets fijos o elásticos de asentamiento) pueden ser necesarios para detallar la sonrisa y la mordida. La cuota de tratamiento incluye un número definido de lotes / refinamientos; movimiento adicional puede incurrir cargos extra según el acuerdo financiero.",
    "<strong>Posible necesidad de brackets tradicionales:</strong> Algunos movimientos dentales no son logrables eficiente o predeciblemente con alineadores. Durante el tratamiento, se puede ofrecer un curso corto de aparatos fijos con elásticos más un ajuste oclusal para perfeccionar las posiciones dentales y la mordida. El paciente puede elegir proceder con unos meses de brackets o dejar los dientes en la mejor posición lograda. Si el cambio a brackets se debe a falta de cumplimiento con el tiempo de uso, se puede incurrir un cargo para cubrir materiales y tiempo del personal.",
    "<strong>Recesión gingival e injerto:</strong> La recesión gingival y la posible necesidad de un injerto gingival por un periodoncista es un riesgo de todo tratamiento ortodóntico, pero puede ser elevado con el uso de alineadores, particularmente en adultos con tejidos gingivales delgados. Notifique a la oficina si comienza a notar recesión gingival que se desarrolla o empeora.",
    "<strong>Retención:</strong> Al final del tratamiento ortodóntico, los retenedores deben usarse según lo recetado para mantener la nueva sonrisa. La retención es de por vida — o mientras desee mantener sus dientes alineados. (Vea el consentimiento separado de Retención y Recidiva.)",
    "<strong>Riesgos generales ortodónticos:</strong> Los mismos riesgos generales que los brackets tradicionales — resorción radicular, descalcificación, conciencia de la ATM y recidiva. El tiempo de uso inadecuado sigue siendo la causa principal de resultados insatisfactorios. Los resultados varían por individuo; ningún resultado específico está garantizado."
   ]
  },
  "source": "Adapted from the American Association of Orthodontists Patient Clear Aligner Supplemental Informed Consent and Compliance Agreement (2024)."
 },
 {
  "id": "consent-surgical",
  "kind": "consent",
  "name": {
   "en": "Surgical Orthodontics",
   "es": "Ortodoncia Quirúrgica"
  },
  "blurb": "Combined ortho-surgical consent.",
  "title": {
   "en": "Informed Consent — Surgical Orthodontics",
   "es": "Consentimiento Informado — Ortodoncia Quirúrgica"
  },
  "sub": {
   "en": "Combined orthognathic surgery and orthodontic treatment.",
   "es": "Tratamiento combinado de cirugía ortognática y ortodoncia."
  },
  "section": "Risks & Acknowledgments",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Date of Birth",
     "es": "Fecha de Nacimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Surgical Procedure",
     "es": "Procedimiento Quirúrgico"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "e.g. Le Fort I + BSSO"
   },
   {
    "label": {
     "en": "Oral Surgeon",
     "es": "Cirujano Oral"
    },
    "group": "Patient Information",
    "type": "text"
   }
  ],
  "cue": "Review Verbally",
  "items": {
   "en": [
    "<strong>Two-phase treatment:</strong> Pre-surgical ortho → surgery → post-surgical ortho. Appearance may worsen pre-surgically — expected.",
    "<strong>Timeline:</strong> Total treatment 2–4 years. Pre-surgical alone may take 12–24 months.",
    "<strong>Surgical risks:</strong> Detailed by OS. Patient must also sign OS consent separately.",
    "<strong>Nerve sensitivity:</strong> Temporary or permanent altered sensation in chin, lips, or teeth may occur.",
    "<strong>Relapse:</strong> Surgical results can relapse without finishing and retention compliance.",
    "<strong>Insurance / financial:</strong> Coverage varies. Patient/RP responsible for uncovered fees.",
    "<strong>Cancellation risk:</strong> Surgery may be postponed if pre-surgical goals not met."
   ],
   "es": [
    "<strong>Tratamiento de dos fases:</strong> Ortodoncia pre-quirúrgica → cirugía → ortodoncia post-quirúrgica. La apariencia puede empeorar pre-quirúrgicamente — esperado.",
    "<strong>Cronograma:</strong> Tratamiento total 2–4 años. La fase pre-quirúrgica sola puede tomar 12–24 meses.",
    "<strong>Riesgos quirúrgicos:</strong> Detallados por el cirujano oral. El paciente también debe firmar el consentimiento del cirujano por separado.",
    "<strong>Sensibilidad nerviosa:</strong> Sensación alterada temporal o permanente en mentón, labios o dientes puede ocurrir.",
    "<strong>Recidiva:</strong> Los resultados quirúrgicos pueden recidivar sin cumplimiento de finalización y retención.",
    "<strong>Seguro / financiero:</strong> La cobertura varía. El paciente / responsable es responsable de cuotas no cubiertas.",
    "<strong>Riesgo de cancelación:</strong> La cirugía puede posponerse si las metas pre-quirúrgicas no se cumplen."
   ]
  }
 },
 {
  "id": "consent-marpe",
  "kind": "consent",
  "name": {
   "en": "MARPE / MSE",
   "es": "MARPE / MSE"
  },
  "blurb": "Micro-implant palatal expansion consent.",
  "title": {
   "en": "Informed Consent — MARPE / MSE",
   "es": "Consentimiento Informado — MARPE / MSE"
  },
  "sub": {
   "en": "Micro-implant assisted rapid palatal expansion.",
   "es": "Expansión palatina rápida asistida por mini-implantes."
  },
  "section": "Risks & Acknowledgments",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Date of Birth",
     "es": "Fecha de Nacimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Device",
     "es": "Dispositivo"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "MARPE",
     "MSE",
     "Hybrid Hyrax"
    ]
   },
   {
    "label": {
     "en": "Procedure Date",
     "es": "Fecha del Procedimiento"
    },
    "group": "Patient Information",
    "type": "date"
   }
  ],
  "cue": "Review Verbally",
  "items": {
   "en": [
    "<strong>TAD (mini-implant) failure:</strong> One or more TADs may loosen, fail to integrate, fracture, or become infected during expansion or consolidation. This may require TAD removal and replacement at a new site, re-fabrication of the appliance, additional visits and cost, or a pause/restart of expansion.",
    "<strong>Asymmetric expansion:</strong> The suture may open more on one side than the other, or the appliance may tip, producing uneven expansion, a shifted upper midline, or a crossbite on one side. This may require adjusting or replacing the appliance, additional treatment time, or in rare cases surgical correction.",
    "<strong>No suture split (non-response):</strong> The mid-palatal suture may not separate despite correct TAD placement and activation, especially in adults or patients with more mature sutures. If no split occurs, expansion may be primarily dental (tipping of teeth) rather than skeletal, activation will be stopped, and treatment may need to be changed — including appliance removal, a second attempt, or surgically assisted expansion (SARPE) with an oral surgeon at additional cost and with its own surgical and anesthesia risks. A successful skeletal split cannot be guaranteed.",
    "<strong>Pain and pressure:</strong> Significant pressure expected during expansion — palate, nasal area, front teeth.",
    "<strong>Midline diastema:</strong> Gap between upper front teeth expected; closes naturally after expansion.",
    "<strong>Nasal / sinus effects:</strong> Expansion affects nasal cavity. Sinus congestion may occur initially.",
    "<strong>Speech changes:</strong> Temporary lisp expected 2–4 weeks.",
    "<strong>Relapse:</strong> Consolidation 4–6 months required before removal. Early removal risks collapse.",
    "<strong>Hygiene:</strong> Rigorous oral hygiene critical. Poor hygiene causes inflammation or infection."
   ],
   "es": [
    "<strong>Falla de mini-implante:</strong> Los TADs pueden fallar o aflojarse. El dispositivo puede necesitar revisión o reemplazo.",
    "<strong>Dolor y presión:</strong> Presión significativa esperada durante la expansión — paladar, área nasal, dientes frontales.",
    "<strong>Diástema en línea media:</strong> Separación entre los dientes frontales superiores esperada; se cierra naturalmente después de la expansión.",
    "<strong>Efectos nasales / sinusales:</strong> La expansión afecta la cavidad nasal. Puede ocurrir congestión sinusal inicialmente.",
    "<strong>Cambios en el habla:</strong> Ceceo temporal esperado por 2–4 semanas.",
    "<strong>Recidiva:</strong> Consolidación de 4–6 meses requerida antes del retiro. El retiro temprano arriesga el colapso.",
    "<strong>Riesgo quirúrgico:</strong> Raramente, puede ser necesaria la RPE asistida quirúrgicamente si la sutura es demasiado rígida.",
    "<strong>Higiene:</strong> La higiene oral rigurosa es crítica. La mala higiene causa inflamación o infección."
   ]
  }
 },
 {
  "id": "consent-tad",
  "kind": "consent",
  "name": {
   "en": "TAD / Mini-Implant",
   "es": "TAD / Mini-Implante"
  },
  "blurb": "Temporary anchorage device consent.",
  "title": {
   "en": "Informed Consent — TAD / Mini-Implant",
   "es": "Consentimiento Informado — TAD / Mini-Implante"
  },
  "sub": {
   "en": "Temporary anchorage device placement.",
   "es": "Colocación de dispositivo de anclaje temporal."
  },
  "section": "Risks, Benefits & Limitations",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Date of Birth",
     "es": "Fecha de Nacimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "TAD Site(s)",
     "es": "Sitio(s) del TAD"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "e.g. between #3 and #4"
   },
   {
    "label": {
     "en": "Quantity",
     "es": "Cantidad"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "1 TAD",
     "2 TADs",
     "3 TADs",
     "4 TADs"
    ]
   },
   {
    "label": {
     "en": "Purpose / Procedure",
     "es": "Propósito / Procedimiento"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "e.g. molar intrusion, distalization anchorage",
    "wide": true
   },
   {
    "label": {
     "en": "Adverse reaction to anesthetics?",
     "es": "¿Reacción adversa a anestésicos?"
    },
    "group": "Patient Information",
    "type": "choice",
    "options": [
     "Yes",
     "No"
    ]
   },
   {
    "label": {
     "en": "Tobacco use?",
     "es": "¿Uso de tabaco?"
    },
    "group": "Patient Information",
    "type": "choice",
    "options": [
     "Yes",
     "No"
    ],
    "wide": true
   }
  ],
  "cue": "Review Verbally",
  "note": {
   "en": "<strong>Purpose of TADs:</strong> Temporary anchorage devices provide a fixed point from which to apply orthodontic force to move teeth. They have changed how some malocclusions are treated and may offer advantages over devices like headgear, facemasks, or jaw surgery. TAD use in orthodontic treatment has generally proved safe and predictable, but the outcome cannot be guaranteed.",
   "es": "<strong>Propósito de los TADs:</strong> Los dispositivos de anclaje temporal proporcionan un punto fijo desde el cual aplicar fuerza ortodóntica para mover dientes. Han cambiado cómo se tratan algunas maloclusiones y pueden ofrecer ventajas sobre dispositivos como casquete, máscara facial o cirugía maxilar. El uso de TADs en tratamiento ortodóntico generalmente ha demostrado ser seguro y predecible, pero el resultado no puede garantizarse."
  },
  "items": {
   "en": [
    "<strong>Tissue irritation:</strong> Irritation to oral tissues may result from TAD placement. Generally short-term, resolving without additional treatment once the TAD is removed. Rarely, additional treatment may be necessary. Proper home care as instructed reduces irritation and inflammation.",
    "<strong>Local anesthetic:</strong> A topical and / or local anesthetic is applied to the gums and / or nearby tissues before placement. Pressure may be felt but not sharp pain. Numbness resolves 1–3 hours. Patient / RP must disclose any prior adverse reaction to anesthetics.",
    "<strong>Root proximity / damage:</strong> TAD placement is typically in close proximity to teeth. The TAD may come in direct contact with the root of a tooth. The root is rarely harmed; if root damage occurs, it usually self-repairs once the TAD is removed. In rare cases, close monitoring of the root and additional dental procedures may become necessary.",
    "<strong>Loosening from forces:</strong> Forces placed on teeth and TADs may cause the device to loosen. If the TAD becomes loose it may need to be removed and placed in a different location.",
    "<strong>Hypoallergenic material / breakage:</strong> TADs are made of medical-grade titanium, a hypoallergenic material. In rare circumstances a TAD may break during insertion or removal. If a residual portion causes irritation, surgical removal may be required.",
    "<strong>Tobacco use:</strong> Chemicals in tobacco can interfere with bone health after TAD placement and may compromise stability and healing. Tobacco use must be disclosed.",
    "<strong>Failure / replacement:</strong> Reported failure rates in the literature are approximately 10–20%. Replacement is generally straightforward. Patient must call the office if the TAD becomes loose.",
    "<strong>Soreness &amp; aftercare:</strong> Soreness expected 3–5 days; OTC pain relief is usually sufficient. Keep clean with chlorhexidine rinse as directed. No food or hot liquids for at least 1 hour post-placement.",
    "<strong>Duration &amp; removal:</strong> TADs are temporary and are removed when their purpose is complete — typically without anesthesia.",
    "<strong>No guarantees:</strong> As with any procedure or medical device, the outcome cannot be guaranteed."
   ],
   "es": [
    "<strong>Irritación tisular:</strong> Puede resultar irritación de tejidos orales por la colocación del TAD. Generalmente a corto plazo, resolviéndose sin tratamiento adicional una vez que el TAD se retira. Raramente, puede ser necesario tratamiento adicional. Cuidado en casa apropiado según indicado reduce la irritación e inflamación.",
    "<strong>Anestésico local:</strong> Se aplica anestésico tópico y / o local a las encías y / o tejidos cercanos antes de la colocación. Puede sentirse presión pero no dolor agudo. La adormilación se resuelve en 1–3 horas. El paciente / responsable debe divulgar cualquier reacción adversa previa a anestésicos.",
    "<strong>Proximidad / daño radicular:</strong> La colocación del TAD es típicamente cercana a los dientes. El TAD puede entrar en contacto directo con la raíz de un diente. La raíz raramente se daña; si ocurre daño radicular, usualmente se auto-repara una vez que el TAD se retira. En casos raros, monitoreo cercano de la raíz y procedimientos dentales adicionales pueden ser necesarios.",
    "<strong>Aflojamiento por fuerzas:</strong> Las fuerzas ejercidas en dientes y TADs pueden causar que el dispositivo se afloje. Si el TAD se afloja puede necesitar ser retirado y colocado en una ubicación diferente.",
    "<strong>Material hipoalergénico / rotura:</strong> Los TADs están hechos de titanio de grado médico, un material hipoalergénico. En circunstancias raras un TAD puede romperse durante la inserción o retiro. Si una porción residual causa irritación, puede requerirse retiro quirúrgico.",
    "<strong>Uso de tabaco:</strong> Los químicos en el tabaco pueden interferir con la salud ósea después de la colocación del TAD y pueden comprometer la estabilidad y cicatrización. El uso de tabaco debe divulgarse.",
    "<strong>Falla / reemplazo:</strong> Las tasas de falla reportadas en la literatura son aproximadamente 10–20%. El reemplazo es generalmente sencillo. El paciente debe llamar a la oficina si el TAD se afloja.",
    "<strong>Molestia y cuidados:</strong> Molestia esperada por 3–5 días; analgésicos OTC son usualmente suficientes. Mantenga limpio con enjuague de clorhexidina según indicado. No comer ni líquidos calientes por al menos 1 hora después de la colocación.",
    "<strong>Duración y retiro:</strong> Los TADs son temporales y se retiran cuando su propósito está completo — típicamente sin anestesia.",
    "<strong>Sin garantías:</strong> Como con cualquier procedimiento o dispositivo médico, el resultado no puede garantizarse."
   ]
  },
  "source": "Adapted from the American Association of Orthodontists Risks, Benefits and Limitations of TADs (2025)."
 },
 {
  "id": "consent-impacted",
  "kind": "consent",
  "name": {
   "en": "Impacted Tooth",
   "es": "Diente Impactado"
  },
  "blurb": "Surgical exposure, ankylosis, root damage, cosmetic risks.",
  "title": {
   "en": "Informed Consent — Impacted Tooth",
   "es": "Consentimiento Informado — Diente Impactado"
  },
  "sub": {
   "en": "For one or more permanent teeth that have not erupted normally and require orthodontic-surgical alignment.",
   "es": "Para uno o más dientes permanentes que no han erupcionado normalmente y requieren alineación quirúrgico-ortodóntica."
  },
  "section": "Risks & Acknowledgments",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Date of Birth",
     "es": "Fecha de Nacimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Impacted Tooth / Teeth",
     "es": "Diente / Dientes Impactados"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "e.g. #11 (UR canine)"
   },
   {
    "label": {
     "en": "Referring Specialist",
     "es": "Especialista Referente"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "OS / Periodontist name"
   }
  ],
  "cue": "Review Verbally",
  "items": {
   "en": [
    "<strong>Diagnostic imaging:</strong> Additional studies such as 3D / CBCT scans or other special radiographs may be recommended at the outset to determine the exact position of the impacted tooth and surrounding structures.",
    "<strong>Imaging during treatment:</strong> Additional diagnostic studies may be necessary during orthodontic treatment to assess the position and condition of the involved teeth.",
    "<strong>Surgical exposure referral:</strong> A referral to an oral surgeon or periodontist may be required to surgically uncover the impacted tooth and / or place a temporary attachment for orthodontic traction. Fees for services performed by other specialists are separate from and additional to NLO orthodontic treatment fees.",
    "<strong>Specialist-specific risks:</strong> The patient / RP should speak directly with the surgical specialist regarding additional risks and limitations of the surgical procedure.",
    "<strong>Detached attachment:</strong> A temporary attachment placed on the impacted tooth may detach during orthodontic treatment. The oral surgeon or periodontist may need to replace it, which may require a second surgical procedure.",
    "<strong>Ankylosis:</strong> In rare cases, an impacted tooth may be fused to the surrounding bone (ankylosis) and may not move with orthodontics. If so, surgical removal of the tooth may be necessary. The space may then be closed with additional orthodontic treatment, or the tooth may need to be replaced by the general dentist (implant, bridge, etc.). The cost of any tooth replacement is separate and additional.",
    "<strong>Damage to adjacent teeth and roots:</strong> An impacted tooth may have already caused damage to adjacent teeth that is not evident until the tooth is moved. During movement, the impacted tooth may push against adjacent roots and damage them. The root of the impacted tooth itself may also shorten during movement. In severe cases, one or more teeth may be lost due to root shortening. This complication may be unavoidable because of the position of the impacted tooth.",
    "<strong>Nerve damage / root canal:</strong> During movement of the impacted tooth, the nerve of the impacted tooth or of adjacent teeth may be damaged. This may be unavoidable because of the position of the impacted tooth, and root canal treatment may become necessary. The cost of root canal treatment is separate and additional to the orthodontic fee.",
    "<strong>Cosmetic differences:</strong> If the impacted tooth is brought into alignment, it may become evident that the tooth is a different shape or color than the adjacent teeth. The patient may choose to ask the general dentist to provide cosmetic correction. The cost of cosmetic correction is separate and additional.",
    "<strong>Uneven gum line / recession:</strong> When alignment is complete, the gum line along the formerly impacted tooth and adjacent teeth may be uneven. Impacted teeth often experience some gum recession during alignment. Improving the gum line may require services from another dental specialist, the cost of which is separate and additional.",
    "<strong>No guarantees:</strong> While most impacted teeth can be successfully aligned, the outcome cannot be guaranteed. The risks above may be unavoidable due to the original position of the tooth, and may necessitate a change in the treatment plan including surgical removal of the impacted tooth."
   ],
   "es": [
    "<strong>Imágenes diagnósticas:</strong> Pueden recomendarse estudios adicionales como tomografías 3D / CBCT u otras radiografías especiales al inicio para determinar la posición exacta del diente impactado y las estructuras adyacentes.",
    "<strong>Imágenes durante el tratamiento:</strong> Pueden ser necesarios estudios diagnósticos adicionales durante el tratamiento ortodóntico para evaluar la posición y condición de los dientes involucrados.",
    "<strong>Referencia para exposición quirúrgica:</strong> Puede requerirse una referencia a un cirujano oral o periodoncista para descubrir quirúrgicamente el diente impactado y / o colocar un attachment temporal para tracción ortodóntica. Las cuotas por servicios realizados por otros especialistas son separadas y adicionales a las cuotas del tratamiento ortodóntico de NLO.",
    "<strong>Riesgos específicos del especialista:</strong> El paciente / responsable debe hablar directamente con el especialista quirúrgico sobre riesgos adicionales y limitaciones del procedimiento quirúrgico.",
    "<strong>Attachment desprendido:</strong> Un attachment temporal colocado en el diente impactado puede desprenderse durante el tratamiento ortodóntico. El cirujano oral o periodoncista puede necesitar reemplazarlo, lo cual puede requerir un segundo procedimiento quirúrgico.",
    "<strong>Anquilosis:</strong> En casos raros, un diente impactado puede estar fusionado al hueso circundante (anquilosis) y puede no moverse con la ortodoncia. Si es así, puede ser necesaria la extracción quirúrgica del diente. El espacio puede entonces cerrarse con tratamiento ortodóntico adicional, o el diente puede necesitar ser reemplazado por el dentista general (implante, puente, etc.). El costo de cualquier reemplazo dental es separado y adicional.",
    "<strong>Daño a dientes y raíces adyacentes:</strong> Un diente impactado puede haber causado daño a dientes adyacentes que no es evidente hasta que el diente se mueve. Durante el movimiento, el diente impactado puede empujar contra raíces adyacentes y dañarlas. La raíz del diente impactado mismo también puede acortarse durante el movimiento. En casos severos, uno o más dientes pueden perderse debido al acortamiento radicular. Esta complicación puede ser inevitable debido a la posición del diente impactado.",
    "<strong>Daño nervioso / endodoncia:</strong> Durante el movimiento del diente impactado, el nervio del diente impactado o de los dientes adyacentes puede dañarse. Esto puede ser inevitable debido a la posición del diente impactado, y el tratamiento de endodoncia puede volverse necesario. El costo del tratamiento endodóntico es separado y adicional a la cuota ortodóntica.",
    "<strong>Diferencias cosméticas:</strong> Si el diente impactado se alinea, puede hacerse evidente que el diente tiene una forma o color diferente a los dientes adyacentes. El paciente puede elegir pedir al dentista general que provea corrección cosmética. El costo de la corrección cosmética es separado y adicional.",
    "<strong>Línea gingival irregular / recesión:</strong> Cuando la alineación se completa, la línea gingival a lo largo del diente formerly impactado y los dientes adyacentes puede ser irregular. Los dientes impactados a menudo experimentan algo de recesión gingival durante la alineación. Mejorar la línea gingival puede requerir servicios de otro especialista dental, cuyo costo es separado y adicional.",
    "<strong>Sin garantías:</strong> Aunque la mayoría de los dientes impactados pueden alinearse exitosamente, el resultado no puede garantizarse. Los riesgos arriba pueden ser inevitables debido a la posición original del diente, y pueden necesitar un cambio en el plan de tratamiento incluyendo la extracción quirúrgica del diente impactado."
   ]
  },
  "source": "Adapted from the American Association of Orthodontists Informed Consent for an Impacted Tooth or Teeth (Revised 2024)."
 },
 {
  "id": "consent-retainer",
  "kind": "consent",
  "name": {
   "en": "Retention & Relapse",
   "es": "Retención y Recidiva"
  },
  "blurb": "Post-treatment retention consent.",
  "title": {
   "en": "Informed Consent — Retention & Relapse",
   "es": "Consentimiento Informado — Retención y Recidiva"
  },
  "sub": {
   "en": "Signed at debond. Patient acknowledges relapse risk and retention duty.",
   "es": "Firmado al retiro de brackets. El paciente reconoce el riesgo de recidiva y el deber de retención."
  },
  "section": "Risks & Acknowledgments",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Retainer Type",
     "es": "Tipo de Retenedor"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Vivera",
     "Hawley",
     "Essix",
     "Fixed + Removable"
    ]
   },
   {
    "label": {
     "en": "Wear Schedule",
     "es": "Horario de Uso"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "FT × 3 mos, then nights",
     "Nights only",
     "Per Dr"
    ]
   },
   {
    "label": {
     "en": "Retention Check",
     "es": "Revisión de Retención"
    },
    "group": "Patient Information",
    "type": "date"
   }
  ],
  "cue": "Review Verbally",
  "items": {
   "en": [
    "<strong>Teeth shift:</strong> Lifelong tendency to shift. Retainer wear is the only way to maintain results.",
    "<strong>Lifetime commitment:</strong> Retention is not temporary. Patient/RP must understand before signing.",
    "<strong>NLO responsibility:</strong> NLO not responsible for relapse from retainer non-compliance.",
    "<strong>Replacement retainers:</strong> Must replace lost or broken retainers immediately. Fee applies.",
    "<strong>Wisdom teeth:</strong> Current evidence does not support wisdom teeth as a primary cause of significant lower incisor crowding. Discuss removal with GP / OS based on their own indications.",
    "<strong>Fixed retainer:</strong> Diligent flossing with threader required nightly. Wire breaks → call immediately.",
    "<strong>No retreatment guarantee:</strong> Retreatment from non-compliance relapse charged as a new case."
   ],
   "es": [
    "<strong>Los dientes se mueven:</strong> Tendencia de por vida a moverse. El uso del retenedor es la única manera de mantener los resultados.",
    "<strong>Compromiso de por vida:</strong> La retención no es temporal. El paciente / responsable debe entender esto antes de firmar.",
    "<strong>Responsabilidad de NLO:</strong> NLO no es responsable de la recidiva por incumplimiento del retenedor.",
    "<strong>Retenedores de reemplazo:</strong> Debe reemplazar retenedores perdidos o rotos inmediatamente. Aplica cuota.",
    "<strong>Muelas del juicio:</strong> La evidencia actual no apoya las muelas del juicio como causa principal de apiñamiento significativo de incisivos inferiores. Discuta la extracción con el dentista general / cirujano oral basado en sus propias indicaciones.",
    "<strong>Retenedor fijo:</strong> Hilo dental diligente con enhebrador requerido cada noche. Si el alambre se rompe → llame inmediatamente.",
    "<strong>Sin garantía de re-tratamiento:</strong> El re-tratamiento por recidiva por incumplimiento se cobra como caso nuevo."
   ]
  }
 },
 {
  "id": "consent-gingivectomy",
  "kind": "consent",
  "name": {
   "en": "Gingivectomy",
   "es": "Gingivectomía / Tejido Blando"
  },
  "blurb": "Soft-tissue procedure consent: electrosurgery, troughing, operculectomy, frenectomy.",
  "title": {
   "en": "Informed Consent — Gingivectomy / Soft-Tissue Procedure",
   "es": "Consentimiento Informado — Gingivectomía / Procedimiento de Tejido Blando"
  },
  "sub": {
   "en": "For in-office electrosurgery gingivectomy and related soft-tissue procedures (troughing, operculectomy, frenectomy).",
   "es": "Para gingivectomía con electrocirugía en oficina y procedimientos relacionados de tejido blando (troughing, operculectomía, frenectomía)."
  },
  "section": "Risks & Acknowledgments",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Date of Birth",
     "es": "Fecha de Nacimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Procedure",
     "es": "Procedimiento"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Gingivectomy (cosmetic / orthodontic)",
     "Troughing (around bracket / band)",
     "Operculectomy",
     "Frenectomy (labial / lingual)",
     "Combined — see chart"
    ]
   },
   {
    "label": {
     "en": "Procedure Site",
     "es": "Sitio del Procedimiento"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "e.g. #8, #9 buccal"
   },
   {
    "label": {
     "en": "Technique"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Electrosurgery",
     "Diode laser",
     "Scalpel"
    ]
   },
   {
    "label": {
     "en": "Treating Clinician",
     "es": "Clínico Tratante"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "Dr. Akhavan"
   },
   {
    "label": {
     "en": "Adverse reaction to anesthetics?",
     "es": "¿Reacción adversa a anestésicos?"
    },
    "group": "Patient Information",
    "type": "choice",
    "options": [
     "Yes",
     "No"
    ]
   }
  ],
  "cue": "Review Verbally",
  "note": {
   "en": "<strong>About this procedure:</strong> A small amount of gum tissue is reshaped or removed using electrosurgery (or laser / scalpel as indicated) to expose more tooth structure, allow proper bracket / band placement, remove an obstructing flap of gum, or release a restrictive frenum. Local anesthetic is used. The procedure is generally safe and well-tolerated, but the outcome cannot be guaranteed.",
   "es": "<strong>Sobre este procedimiento:</strong> Una pequeña cantidad de tejido gingival se remodela o remueve usando electrocirugía (o láser / bisturí según se indique) para exponer más estructura dental, permitir la colocación apropiada de brackets / bandas, remover una solapa obstructiva de encía, o liberar un frenillo restrictivo. Se usa anestésico local. El procedimiento es generalmente seguro y bien tolerado, pero el resultado no puede garantizarse."
  },
  "items": {
   "en": [
    "<strong>Local anesthetic:</strong> A topical and / or local anesthetic will be applied to the gum tissue before the procedure. Pressure may be felt but not sharp pain. Numbness resolves 1–3 hours. The patient / RP must disclose any prior adverse reaction to anesthetics.",
    "<strong>Bleeding:</strong> Minor oozing during and immediately after the procedure is normal. Firm gauze pressure controls most bleeding within 10–15 minutes. Persistent bleeding beyond 30 minutes that does not respond to pressure must be reported to the office.",
    "<strong>Eschar (tissue crust):</strong> With electrosurgery, the treated tissue will appear white, gray, or have a thin surface crust for several days — this is normal and protects the wound. Do NOT scrape or remove the eschar; it sloughs naturally within 3–7 days.",
    "<strong>Discomfort:</strong> Mild burning, soreness, or pressure for 1–2 days is expected. OTC analgesics (ibuprofen 200–400 mg q6–8h with food, or acetaminophen 500–650 mg q6h, max 3 g / day) are typically sufficient. No aspirin.",
    "<strong>Swelling:</strong> Mild local swelling may peak at 48–72 hours. Ice externally for the first 24 hours; warm compresses thereafter if needed. Resolves by the end of week 1.",
    "<strong>Tissue regrowth:</strong> Gum tissue can grow back, particularly if oral hygiene is poor or if the underlying tooth-position issue (e.g., delayed eruption, mouth breathing, hyperplasia) is not addressed. A second procedure may be needed to refine the result.",
    "<strong>Cosmetic result &amp; symmetry:</strong> Gum-line symmetry and final appearance can vary based on biology and healing. Final tissue contour is not visible until 3 months after the procedure. No specific cosmetic outcome can be guaranteed.",
    "<strong>Sensitivity:</strong> The exposed tooth surface or root area may be temporarily sensitive to cold, heat, or sweet foods for 1–2 weeks. Sensitivity toothpaste may help.",
    "<strong>Adjacent structures:</strong> Care is taken to protect adjacent teeth and tissue. In rare cases, minor superficial damage to enamel near the treated site or to a small adjacent area of gum may occur. Such damage typically heals without further intervention.",
    "<strong>Hygiene is critical for healing:</strong> Diligent oral hygiene during the healing phase is essential. After 24 hrs, warm saltwater rinses (½ tsp / 8 oz) 2–3×/day. Chlorhexidine 0.12% rinse if prescribed. Gentle soft-toothbrush cleaning of surrounding teeth from day 2.",
    "<strong>Tobacco / smoking:</strong> Tobacco use slows healing, increases the risk of regrowth, and may darken the healing tissue. The patient agrees to avoid tobacco for at least 72 hours post-procedure (and ideally throughout healing).",
    "<strong>Frenectomy specifics (if applicable):</strong> A frenectomy releases a tight or low-attached frenum to permit gingival closure or tongue / lip mobility. Mild discomfort and a small white healing area are expected. Speech, eating, and oral function recover within days.",
    "<strong>Operculectomy specifics (if applicable):</strong> Removal of an operculum (gum flap over a partially-erupted tooth, typically a molar) eliminates a food trap and allows the tooth to erupt normally. The flap can re-form if eruption stalls — a re-procedure may be needed.",
    "<strong>No guarantees:</strong> As with any procedure, the outcome cannot be guaranteed. The risks above may occur despite proper technique and care."
   ],
   "es": [
    "<strong>Anestésico local:</strong> Se aplicará anestésico tópico y / o local al tejido gingival antes del procedimiento. Puede sentirse presión pero no dolor agudo. La adormilación se resuelve en 1–3 horas. El paciente / responsable debe divulgar cualquier reacción adversa previa a anestésicos.",
    "<strong>Sangrado:</strong> Supuración menor durante e inmediatamente después del procedimiento es normal. Presión firme con gasa controla la mayoría del sangrado en 10–15 minutos. Sangrado persistente más allá de 30 minutos que no responde a presión debe reportarse a la oficina.",
    "<strong>Escara (costra de tejido):</strong> Con electrocirugía, el tejido tratado aparecerá blanco, gris, o tendrá una costra superficial delgada por varios días — esto es normal y protege la herida. NO raspe ni remueva la escara; se desprende naturalmente en 3–7 días.",
    "<strong>Molestia:</strong> Ardor leve, sensibilidad o presión por 1–2 días es esperado. Analgésicos OTC (ibuprofeno 200–400 mg cada 6–8 hrs con comida, o acetaminofén 500–650 mg cada 6 hrs, máx 3 g / día) son típicamente suficientes. Sin aspirina.",
    "<strong>Inflamación:</strong> Inflamación local leve puede alcanzar pico a las 48–72 horas. Hielo externo las primeras 24 horas; compresas tibias después si es necesario. Se resuelve al final de la semana 1.",
    "<strong>Recrecimiento del tejido:</strong> El tejido gingival puede crecer de nuevo, particularmente si la higiene oral es mala o si el problema subyacente de posición dental (ej. erupción retrasada, respiración bucal, hiperplasia) no se aborda. Puede ser necesario un segundo procedimiento para refinar el resultado.",
    "<strong>Resultado cosmético y simetría:</strong> La simetría de la línea gingival y la apariencia final pueden variar según la biología y la cicatrización. El contorno final del tejido no es visible hasta 3 meses después del procedimiento. No se puede garantizar un resultado cosmético específico.",
    "<strong>Sensibilidad:</strong> La superficie dental expuesta o área radicular puede ser temporalmente sensible al frío, calor o alimentos dulces por 1–2 semanas. Pasta dental para sensibilidad puede ayudar.",
    "<strong>Estructuras adyacentes:</strong> Se tiene cuidado para proteger los dientes y tejidos adyacentes. En casos raros, puede ocurrir daño superficial menor al esmalte cerca del sitio tratado o a una pequeña área adyacente de encía. Tal daño típicamente sana sin intervención adicional.",
    "<strong>La higiene es crítica para la cicatrización:</strong> La higiene oral diligente durante la fase de cicatrización es esencial. Después de 24 hrs, enjuagues tibios de agua salada (½ cdita / 8 oz) 2–3×/día. Enjuague de clorhexidina 0.12% si está recetado. Cepillado suave con cepillo blando de los dientes circundantes desde el día 2.",
    "<strong>Tabaco / fumar:</strong> El uso de tabaco retrasa la cicatrización, aumenta el riesgo de recrecimiento, y puede oscurecer el tejido en cicatrización. El paciente acuerda evitar el tabaco por al menos 72 horas post-procedimiento (e idealmente durante toda la cicatrización).",
    "<strong>Detalles de frenectomía (si aplica):</strong> Una frenectomía libera un frenillo apretado o de inserción baja para permitir el cierre gingival o la movilidad de lengua / labio. Molestia leve y un área blanca pequeña de cicatrización son esperadas. El habla, comer y la función oral se recuperan en días.",
    "<strong>Detalles de operculectomía (si aplica):</strong> El retiro de un opérculo (solapa de encía sobre un diente parcialmente erupcionado, típicamente una muela) elimina una trampa de comida y permite que el diente erupcione normalmente. La solapa puede re-formarse si la erupción se detiene — puede ser necesario un re-procedimiento.",
    "<strong>Sin garantías:</strong> Como con cualquier procedimiento, el resultado no puede garantizarse. Los riesgos arriba pueden ocurrir a pesar de la técnica y cuidado apropiados."
   ]
  }
 },
 {
  "id": "consent-bonded",
  "kind": "consent",
  "name": {
   "en": "Bonded Lingual Retainer",
   "es": "Retenedor Lingual Fijo"
  },
  "blurb": "Fixed retainer risks, repair costs, hygiene requirements.",
  "title": {
   "en": "Informed Consent — Bonded Lingual Retainer",
   "es": "Consentimiento Informado — Retenedor Lingual Fijo"
  },
  "sub": {
   "en": "For fixed / \"permanent\" lingual retainers (smooth or braided wire bonded to the lingual surface of teeth).",
   "es": "Para retenedores linguales fijos / \"permanentes\" (alambre liso o trenzado adherido a la superficie lingual de los dientes)."
  },
  "section": "Risks, Benefits & Limitations",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Date of Birth",
     "es": "Fecha de Nacimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Arch",
     "es": "Arco"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Lower 3-3",
     "Upper 3-3",
     "Upper & Lower",
     "Other (note in chart)"
    ]
   },
   {
    "label": {
     "en": "Wire Type",
     "es": "Tipo de Alambre"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Braided multi-strand",
     "Smooth round",
     "Per Dr"
    ]
   }
  ],
  "cue": "Review Verbally",
  "note": {
   "en": "<strong>About bonded lingual retainers:</strong> A metal wire is affixed to the back (lingual) surface of the front teeth using a light-cure resin, similar to bracket bonding. Use of a bonded lingual retainer is generally a safe and predictable procedure for retaining tooth alignment after orthodontic treatment, but the outcome cannot be guaranteed.",
   "es": "<strong>Sobre los retenedores linguales fijos:</strong> Un alambre metálico se adhiere a la superficie posterior (lingual) de los dientes frontales usando una resina de fotopolimerización, similar al proceso de adhesión de brackets. El uso de un retenedor lingual fijo es generalmente un procedimiento seguro y predecible para retener la alineación dental después del tratamiento ortodóntico, pero el resultado no puede garantizarse."
  },
  "items": {
   "en": [
    "<strong>Biannual dental cleanings required:</strong> Twice-yearly cleanings and evaluations by the general dentist are required to maintain oral health in the region of the bonded retainer. Diligent oral hygiene around the wire is critical. Gum disease, tooth decay, and even tooth loss may result from poor hygiene or dietary choices while the bonded retainer is in place.",
    "<strong>Dislodgement / aspiration:</strong> As with any oral appliance, the bonded retainer may become dislodged, swallowed, aspirated, and / or cause tongue or gum irritation. This may also occur during the original placement.",
    "<strong>Detachment &amp; uncontrolled movement:</strong> If the bond on any tooth fails, the affected tooth or teeth may move in an uncontrolled manner. The orthodontist may repair the retainer with new composite, but a repair is often less durable than the original bond and there is no guarantee how long it will last. Additional repairs incur additional costs. A small amount of enamel may be removed during repair or removal.",
    "<strong>Damage / distortion → re-treatment:</strong> Damage or distortion of the bonded retainer may lead to unintended tooth movement, in which case orthodontic re-treatment may be required at new fees assessed at time of service.",
    "<strong>Backup clear retainer provided:</strong> NLO provides every patient with a clear (Trutain / Essix) retainer at debond in addition to any bonded retainer. If the bonded retainer is later removed or fails, the clear retainer must be worn diligently to maintain alignment. Custom removable retainers should be worn indefinitely. Lost or ill-fitting clear retainers must be replaced immediately to prevent shifting.",
    "<strong>Removal / replacement fees:</strong> Procedures to remove and / or replace a bonded lingual retainer will incur additional fees, determined at the time of service.",
    "<strong>No guarantees:</strong> As with any procedure, the outcome of bonded retention cannot be guaranteed."
   ],
   "es": [
    "<strong>Limpiezas dentales semestrales requeridas:</strong> Se requieren limpiezas y evaluaciones dos veces al año por el dentista general para mantener la salud oral en la región del retenedor fijo. La higiene oral diligente alrededor del alambre es crítica. La enfermedad gingival, la caries dental e incluso la pérdida de dientes pueden resultar de mala higiene o elecciones dietéticas mientras el retenedor fijo está colocado.",
    "<strong>Desprendimiento / aspiración:</strong> Como con cualquier aparato oral, el retenedor fijo puede desprenderse, ser tragado, aspirado, y/o causar irritación de la lengua o encías. Esto también puede ocurrir durante la colocación original.",
    "<strong>Desprendimiento y movimiento descontrolado:</strong> Si la adhesión en algún diente falla, el diente o dientes afectados pueden moverse de manera descontrolada. El ortodoncista puede reparar el retenedor con composite nuevo, pero una reparación es a menudo menos durable que la adhesión original y no hay garantía de cuánto durará. Reparaciones adicionales incurrirán costos adicionales. Una pequeña cantidad de esmalte puede removerse durante la reparación o retiro.",
    "<strong>Daño / distorsión → re-tratamiento:</strong> Daño o distorsión del retenedor fijo puede llevar a movimiento dental no intencionado, en cuyo caso puede requerirse re-tratamiento ortodóntico a nuevas cuotas evaluadas en el momento del servicio.",
    "<strong>Retenedor transparente de respaldo provisto:</strong> NLO provee a cada paciente un retenedor transparente (Trutain / Essix) al retiro de brackets además de cualquier retenedor fijo. Si el retenedor fijo se retira posteriormente o falla, el retenedor transparente debe usarse diligentemente para mantener la alineación. Los retenedores removibles personalizados deben usarse indefinidamente. Los retenedores transparentes perdidos o que ya no ajustan deben reemplazarse inmediatamente para prevenir el movimiento dental.",
    "<strong>Cuotas de retiro / reemplazo:</strong> Los procedimientos para retirar y / o reemplazar un retenedor lingual fijo incurrirán cuotas adicionales, determinadas en el momento del servicio.",
    "<strong>Sin garantías:</strong> Como con cualquier procedimiento, el resultado de la retención fija no puede garantizarse."
   ]
  },
  "source": "Adapted from the American Association of Orthodontists Risks and Limitations of Bonded Lingual Retainers (2025)."
 },
 {
  "id": "consent-osa",
  "kind": "consent",
  "name": {
   "en": "Sleep Apnea / Appliance",
   "es": "Apnea del Sueño / Aparato"
  },
  "blurb": "OSA oral appliance therapy consent.",
  "title": {
   "en": "Informed Consent — Sleep Apnea Oral Appliance",
   "es": "Consentimiento Informado — Aparato Oral para Apnea del Sueño"
  },
  "sub": {
   "en": "Oral appliance therapy for snoring and obstructive sleep apnea (OSA).",
   "es": "Terapia con aparato oral para ronquidos y apnea obstructiva del sueño (OSA)."
  },
  "section": "Risks, Benefits & Limitations",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Date of Birth",
     "es": "Fecha de Nacimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Diagnosis Status",
     "es": "Estado del Diagnóstico"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Snoring only — no diagnosed OSA",
     "Mild OSA",
     "Moderate OSA",
     "Severe OSA",
     "Pending sleep study"
    ]
   },
   {
    "label": {
     "en": "Sleep Specialist / Physician",
     "es": "Especialista del Sueño / Médico"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "Name & office"
   },
   {
    "label": {
     "en": "Appliance Type",
     "es": "Tipo de Aparato"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Mandibular advancement device (MAD)",
     "Tongue retaining device (TRD)",
     "Custom — see chart"
    ]
   },
   {
    "label": {
     "en": "Diagnostic Sleep Study Date",
     "es": "Fecha del Estudio del Sueño"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Follow-up Sleep Study",
     "es": "Estudio del Sueño de Seguimiento"
    },
    "group": "Patient Information",
    "type": "date"
   }
  ],
  "cue": "Review Verbally",
  "note": {
   "en": "<strong>Snoring vs. OSA:</strong> Snoring is noise from partial airway closure during sleep — it may be only the noise itself, but it may also indicate a more serious disorder, Obstructive Sleep Apnea. OSA is a serious condition where the airway closes many times during the night, reducing blood oxygen and disrupting sleep. OSA is associated with daytime sleepiness, irregular high blood pressure, and increased risk of heart attack and stroke.",
   "es": "<strong>Ronquidos vs. OSA:</strong> El ronquido es ruido del cierre parcial de las vías respiratorias durante el sueño — puede ser solo el ruido en sí, pero también puede indicar un trastorno más serio: la Apnea Obstructiva del Sueño. La OSA es una condición seria donde las vías respiratorias se cierran muchas veces durante la noche, reduciendo el oxígeno en sangre y interrumpiendo el sueño. La OSA está asociada con somnolencia diurna, presión arterial alta irregular, y riesgo aumentado de ataque cardíaco y derrame."
  },
  "items": {
   "en": [
    "<strong>Medical / sleep specialist diagnosis required:</strong> Because any sleep-disordered breathing may represent a health risk, all individuals are advised to consult with their physician and / or sleep specialist for an accurate diagnosis before oral appliance therapy.",
    "<strong>Candidacy:</strong> Oral appliances may be helpful for snoring and sleep apnea. Patients diagnosed with mild or moderate OSA are better candidates for improvement with this therapy than those with severe OSA. Appliances work by protruding the mandible and keeping the tongue forward, opening the airway in the throat.",
    "<strong>No guarantees:</strong> Clinical research supports oral appliance benefit for many patients, but there are no guarantees this therapy will be successful for every individual. Each person presents unique circumstances. Some patients may be unable to tolerate the appliance.",
    "<strong>Side effects:</strong> Some patients develop temporary side effects such as excessive salivation, sore jaw joints (TMJ), sore teeth, and slight bite changes. These usually diminish within an hour of appliance removal. On rare occasions a permanent bite change may occur, possibly requiring specialized dental care.",
    "<strong>Annual appliance check:</strong> The oral appliance should be checked at least once a year for proper fit, with the mouth and jaw joint examined for healthy condition. If unusual symptoms occur, do NOT continue wearing the appliance — schedule an office visit and contact the dentist immediately.",
    "<strong>Subjective vs. objective improvement:</strong> Patients may feel more refreshed and alert during the day after sleeping with an oral appliance. This subjective evidence may be misleading. The only way to accurately measure whether the appliance keeps oxygen levels sufficient to prevent abnormal heart rhythms is a follow-up sleep test, performed in consultation with the sleep specialist, while wearing the appliance.",
    "<strong>Diagnostic records &amp; co-management:</strong> Baseline records (models, photos, x-rays, etc.) may be obtained. Consultations with other specialists — sleep specialists, ENT, oral &amp; maxillofacial surgeons — may be required for proper diagnosis and treatment.",
    "<strong>Financial responsibility:</strong> While the appliance may be covered by medical insurance, the patient accepts financial responsibility for therapy. The patient acknowledges receipt of a copy of this consent form."
   ],
   "es": [
    "<strong>Diagnóstico médico / especialista del sueño requerido:</strong> Debido a que cualquier trastorno respiratorio del sueño puede representar un riesgo de salud, se recomienda a todas las personas consultar con su médico y / o especialista del sueño para un diagnóstico preciso antes de la terapia con aparato oral.",
    "<strong>Candidatura:</strong> Los aparatos orales pueden ser útiles para ronquidos y apnea del sueño. Los pacientes diagnosticados con OSA leve o moderada son mejores candidatos para mejorar con esta terapia que aquellos con OSA severa. Los aparatos funcionan protrudiendo la mandíbula y manteniendo la lengua hacia adelante, abriendo el espacio de las vías respiratorias en la garganta.",
    "<strong>Sin garantías:</strong> La investigación clínica apoya el beneficio del aparato oral para muchos pacientes, pero no hay garantías de que esta terapia sea exitosa para cada individuo. Cada persona presenta circunstancias únicas. Algunos pacientes pueden ser incapaces de tolerar el aparato.",
    "<strong>Efectos secundarios:</strong> Algunos pacientes desarrollan efectos secundarios temporales como salivación excesiva, dolor en las articulaciones de la mandíbula (ATM), dolor dental y cambios leves en la mordida. Usualmente disminuyen dentro de una hora del retiro del aparato. En ocasiones raras puede ocurrir un cambio permanente en la mordida, posiblemente requiriendo cuidado dental especializado.",
    "<strong>Revisión anual del aparato:</strong> El aparato oral debe revisarse al menos una vez al año para verificar el ajuste apropiado, con la boca y la articulación mandibular examinadas para condición saludable. Si ocurren síntomas inusuales, NO continúe usando el aparato — programe una visita y contacte al dentista inmediatamente.",
    "<strong>Mejora subjetiva vs. objetiva:</strong> Los pacientes pueden sentirse más descansados y alertas durante el día después de dormir con un aparato oral. Esta evidencia subjetiva puede ser engañosa. La única manera de medir con precisión si el aparato mantiene los niveles de oxígeno suficientes para prevenir ritmos cardíacos anormales es un estudio del sueño de seguimiento, realizado en consulta con el especialista del sueño, mientras se usa el aparato.",
    "<strong>Registros diagnósticos y co-manejo:</strong> Pueden obtenerse registros base (modelos, fotos, radiografías, etc.). Pueden requerirse consultas con otros especialistas — especialistas del sueño, ENT, cirujanos orales y maxilofaciales — para diagnóstico y tratamiento apropiado.",
    "<strong>Responsabilidad financiera:</strong> Aunque el aparato puede estar cubierto por el seguro médico, el paciente acepta la responsabilidad financiera por la terapia. El paciente reconoce haber recibido una copia de este formulario de consentimiento."
   ]
  },
  "source": "Adapted from the American Association of Orthodontists Obstructive Sleep Apnea Informed Consent (2024)."
 },
 {
  "id": "consent-mouthguard",
  "kind": "consent",
  "name": {
   "en": "Mouthguard Waiver",
   "es": "Liberación de Protector Bucal"
  },
  "blurb": "Sports mouthguard release and liability waiver.",
  "title": {
   "en": "Mouthguard Release & Waiver",
   "es": "Liberación y Renuncia de Protector Bucal"
  },
  "sub": {
   "en": "Release of liability for mouthguards provided by or recommended by Next Level Orthodontics for sports and recreational activities.",
   "es": "Liberación de responsabilidad por protectores bucales provistos o recomendados por Next Level Orthodontics para deportes y actividades recreativas."
  },
  "section": "Acknowledgment & Release",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Date of Birth",
     "es": "Fecha de Nacimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Sport / Activity",
     "es": "Deporte / Actividad"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "e.g. football, lacrosse, BJJ"
   },
   {
    "label": {
     "en": "Mouthguard Type",
     "es": "Tipo de Protector Bucal"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Custom orthodontic mouthguard",
     "Boil-and-bite",
     "Recommended (patient-supplied)"
    ]
   }
  ],
  "cue": "Review Verbally",
  "note": {
   "en": "<strong>Important:</strong> The risk of serious injury to the mouth is inherent in virtually any sport or activity that may result in trauma to the head. Wearing a mouthguard is strongly encouraged for all such activities.",
   "es": "<strong>Importante:</strong> El riesgo de lesión grave a la boca es inherente en virtualmente cualquier deporte o actividad que pueda resultar en trauma a la cabeza. Se recomienda enfáticamente el uso de un protector bucal para todas estas actividades."
  },
  "items": {
   "en": [
    "<strong>Mouthguard provision:</strong> Next Level Orthodontics is either providing a mouthguard or recommending its use as part of an educational program to encourage participants to understand the benefits of wearing a mouthguard.",
    "<strong>Mouthguards reduce, but do not prevent, injuries:</strong> The wearing of a mouthguard of any kind cannot prevent injuries from occurring. However, in most cases it may help reduce the degree of severity of injuries.",
    "<strong>Inherent sport risk:</strong> Participating in contact, collision, and recreational sports carries an inherent risk of dental, oral, head, and facial injury that cannot be eliminated.",
    "<strong>Aspiration risk:</strong> The patient / responsible party acknowledges the rare but possible risk that a mouthguard could become dislodged and aspirated during use.",
    "<strong>Release of liability:</strong> The patient / responsible party releases Next Level Orthodontics, Dr. Amir Akhavan, and the staff from all liability of any kind resulting from sporting injuries (including aspiration) and / or the providing of the mouthguard, and waives all claims related thereto.",
    "<strong>Care &amp; replacement:</strong> The mouthguard should be cleaned after each use, stored in its case, and replaced when worn or if it no longer fits properly. A poorly fitting mouthguard offers reduced protection."
   ],
   "es": [
    "<strong>Provisión del protector bucal:</strong> Next Level Orthodontics está proveyendo un protector bucal o recomendando su uso como parte de un programa educativo para fomentar que los participantes entiendan los beneficios de usar un protector bucal.",
    "<strong>Los protectores bucales reducen, pero no previenen, las lesiones:</strong> El uso de un protector bucal de cualquier tipo no puede prevenir que ocurran lesiones. Sin embargo, en la mayoría de los casos puede ayudar a reducir el grado de severidad de las lesiones.",
    "<strong>Riesgo deportivo inherente:</strong> Participar en deportes de contacto, colisión y recreativos lleva un riesgo inherente de lesión dental, oral, de cabeza y facial que no puede eliminarse.",
    "<strong>Riesgo de aspiración:</strong> El paciente / responsable reconoce el riesgo raro pero posible de que un protector bucal pueda desprenderse y ser aspirado durante el uso.",
    "<strong>Liberación de responsabilidad:</strong> El paciente / responsable libera a Next Level Orthodontics, al Dr. Amir Akhavan y al personal de toda responsabilidad de cualquier tipo resultante de lesiones deportivas (incluyendo aspiración) y / o el suministro del protector bucal, y renuncia a todos los reclamos relacionados.",
    "<strong>Cuidado y reemplazo:</strong> El protector bucal debe limpiarse después de cada uso, guardarse en su estuche, y reemplazarse cuando se desgaste o si ya no se ajusta correctamente. Un protector bucal mal ajustado ofrece protección reducida."
   ]
  },
  "source": "Adapted from the American Association of Orthodontists Mouthguard Release and Waiver (Revised 2024)."
 },
 {
  "id": "consent-photo",
  "kind": "consent",
  "name": {
   "en": "Records & Photos",
   "es": "Registros y Fotos"
  },
  "blurb": "Photo release and records use.",
  "title": {
   "en": "Consent — Records, Photos & Research Use",
   "es": "Consentimiento — Registros, Fotos y Uso de Investigación"
  },
  "sub": {
   "en": "Photo release, records use, and optional research / marketing consent.",
   "es": "Liberación de fotos, uso de registros y consentimiento opcional de investigación / marketing."
  },
  "section": "Authorizations",
  "fields": [
   {
    "label": {
     "en": "Patient Name",
     "es": "Nombre del Paciente"
    },
    "group": "Patient Information",
    "type": "text"
   },
   {
    "label": {
     "en": "Date of Birth",
     "es": "Fecha de Nacimiento"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Date",
     "es": "Fecha"
    },
    "group": "Patient Information",
    "type": "date"
   },
   {
    "label": {
     "en": "Responsible Party",
     "es": "Parte Responsable"
    },
    "group": "Patient Information",
    "type": "text",
    "placeholder": "or Self"
   },
   {
    "label": {
     "en": "Relationship",
     "es": "Parentesco"
    },
    "group": "Patient Information",
    "type": "select",
    "options": [
     "Self",
     "Parent",
     "Guardian",
     "Spouse"
    ],
    "wide": true
   }
  ],
  "cue": "Review Each",
  "note": {
   "en": "Optional authorizations (marketing, research) are not required for treatment and may be revoked at any time by written notice to NLO."
  },
  "authorizations": {
   "en": [
    "<strong>Clinical Records:</strong> Authorize NLO to take radiographs, photographs, and study models for diagnosis and treatment.",
    "<strong>Photography for Treatment:</strong> Authorize photographs / video of teeth, face, and smile as part of records and documentation.",
    "<strong>Social Media / Marketing (Optional):</strong> Voluntarily authorize NLO to use before-and-after photos / video for promotional purposes including social media and website. No compensation. May revoke in writing at any time.",
    "<strong>Professional Education / Research (Optional):</strong> Authorize use of de-identified records for education, research, or professional presentations. No PII shared without separate consent.",
    "<strong>Records Release:</strong> NLO may release records to other treating providers as needed, upon written request."
   ]
  }
 }
];
