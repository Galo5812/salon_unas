/* =====================================================================
   CONFIGURACIÓN DEL SITIO
   1) Mientras no conectes Supabase, la página usa los datos de "local".
   2) Al llenar supabaseUrl y supabaseAnonKey, servicios, precios, horarios,
      galería y promociones se leen de la base de datos (editables en admin.html)
      y las reservas consultan disponibilidad real con Google Calendar.
   La "anon/publishable key" es pública por diseño; NUNCA pongas aquí la service_role.
   ===================================================================== */
window.SITE = {
  supabaseUrl: "https://auonkzvtiekyjcifzyek.supabase.co/rest/v1/",        // ej. "https://abcdefgh.supabase.co"
  supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF1b25renZ0aWVreWpjaWZ6eWVrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5ODgzNTQsImV4cCI6MjExMTU2NDM1NH0.nQnmmDj-y3p__hdS1A99qb9yKuWx6nDlTftZcodM0xA",    // Supabase > Project Settings > API > anon / publishable key

  local: {
    nombre: "Nombre del Salón",
    whatsapp: "",           // 52 + 10 dígitos, ej. "5212221234567"
    instagram: "",          // usuario sin @
    direccion: "Dirección pendiente · Puebla, Pue.",
    mapsQuery: "",
    recompensa: "Manicura tradicional gratis",
    politica: "Tolerancia de 15 minutos. Si no puedes asistir, avísanos con 24 horas de anticipación.",
    paso: 30,
    horario: [null, ["10:00","20:00"], ["10:00","20:00"], ["10:00","20:00"], ["10:00","20:00"], ["10:00","20:00"], ["10:00","18:00"]],
    servicios: [
      {id:"mani", cat:"basicos", n:"Manicura tradicional", d:"Recorte, limado, cutículas, base, esmalte y top coat. Masaje opcional.", p:180, min:45, top:true, look:["#E9B8C6","#C98597","plain"]},
      {id:"pedi", cat:"basicos", n:"Pedicura tradicional", d:"Recorte, limado, cutículas, masaje y esmalte.", p:230, min:60, look:["#D9A4B2","#b87787","plain"]},
      {id:"gel", cat:"basicos", n:"Esmaltado permanente (gel)", d:"Esmalte semipermanente con curado UV o LED.", p:250, min:60, top:true, look:["#C98597","#9c5d6b","gloss"]},
      {id:"fren", cat:"basicos", n:"Manicura francesa", d:"Acabado clásico con borde blanco o personalizado.", p:280, min:60, desde:true, look:["#F7E6EB","#F4DCE3","french"]},
      {id:"spa", cat:"basicos", n:"Pedicura spa o de lujo", d:"Exfoliación, hidratación, masaje y esmaltado.", p:420, min:90, look:["#F4DCE3","#D9A4B2","ombre"]},
      {id:"acr", cat:"especial", n:"Extensiones acrílicas", d:"Aplicación de extensiones y construcción de uñas personalizadas.", p:450, min:120, desde:true, top:true, look:["#E9B8C6","#73564D","line"]},
      {id:"poly", cat:"especial", n:"Extensiones de gel o polygel", d:"Extensiones con acabado natural y personalizado.", p:480, min:120, desde:true, look:["#F7E6EB","#D9A4B2","ombre"]},
      {id:"art", cat:"especial", n:"Nail art", d:"Decoraciones, gemas, efectos, estampados y diseños.", p:25, min:10, desde:true, porUna:true, look:["#F4DCE3","#C6A15B","flower"]},
      {id:"rusa", cat:"especial", n:"Manicura rusa", d:"Preparación detallada de la cutícula y acabado preciso.", p:350, min:90, desde:true, look:["#D9A4B2","#9c5d6b","gloss"]},
      {id:"pers", cat:"especial", n:"Diseño personalizado", d:"Diseños especiales para eventos, celebraciones o estilos únicos.", p:350, min:120, desde:true, look:["#73564D","#C6A15B","glitter"]}
    ],
    complementos: [ // precios provisionales
      {id:"rg", n:"Retiro de gel", p:80, min:20}, {id:"ra", n:"Retiro de acrílico", p:120, min:30},
      {id:"rep", n:"Reparación de una uña", p:40, min:15}, {id:"rub", n:"Nivelación con rubber", p:80, min:15},
      {id:"efe", n:"Efectos especiales", p:60, min:15}, {id:"dec", n:"Decoración adicional", p:50, min:15},
      {id:"lar", n:"Largo extra", p:60, min:15}
    ],
    galeria: [ // ilustraciones de muestra hasta subir fotos reales
      {n:"Rosa empolvado", f:"manicura", look:["#E9B8C6","#C98597","plain"]},
      {n:"Francesa clásica", f:"manicura", look:["#F7E6EB","#F4DCE3","french"]},
      {n:"Ombré baby boomer", f:"gel", look:["#FFFDFC","#E9B8C6","ombre"]},
      {n:"Línea dorada", f:"acrilico", look:["#F4DCE3","#73564D","line"]},
      {n:"Flores delicadas", f:"nailart", look:["#FFFDFC","#D9A4B2","flower"]},
      {n:"Brillo champán", f:"temporada", look:["#73564D","#C6A15B","glitter"]},
      {n:"Puntos minimal", f:"nailart", look:["#F7E6EB","#73564D","dots"]},
      {n:"Pedicura coral", f:"pedicura", look:["#e8a5a0","#c7746e","gloss"]},
      {n:"Café latte", f:"gel", look:["#b89283","#73564D","gloss"]},
      {n:"Navidad dorada", f:"temporada", look:["#9c3b4b","#C6A15B","glitter"]},
      {n:"Almendra nude", f:"acrilico", look:["#ecd0c4","#c9a294","plain"]},
      {n:"Pedicura francesa", f:"pedicura", look:["#FFFDFC","#F4DCE3","french"]}
    ],
    promociones: [ // ejemplos
      {t:"Martes de gel", d:"Esmaltado permanente con 15% de descuento todos los martes.", v:"Promoción de ejemplo"},
      {t:"Mani + pedi", d:"Manicura y pedicura tradicional juntas por $370.", v:"Promoción de ejemplo"}
    ],
    resenas: []
  }
};
