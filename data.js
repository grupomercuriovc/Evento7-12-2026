/*
 * Contenido del evento. Se carga antes que app.js y expone window.EVENT_DATA.
 * Las categorías son las 28 visibles en https://serviciar.info (catálogo público).
 * Los slugs son los reales de Firestore: algunos llevan acento, por eso las URLs
 * se construyen con encodeURIComponent() en app.js.
 */
(function () {
  'use strict';

  var site = 'https://serviciar.info';

  var categories = [
    { name: 'Plomería', slug: 'plomeria' },
    { name: 'Electricidad', slug: 'electricidad' },
    { name: 'Electrodomésticos', slug: 'electrodomesticos' },
    { name: 'Estética', slug: 'estetica' },
    { name: 'Construcción', slug: 'construccion' },
    { name: 'Gasista', slug: 'gasista' },
    { name: 'Cerrajería', slug: 'cerrajeria' },
    { name: 'Pintura', slug: 'pintura' },
    { name: 'Jardinería', slug: 'jardineria' },
    { name: 'Automotriz', slug: 'automotriz' },
    { name: 'Carpintería', slug: 'carpinteria' },
    { name: 'Computadoras', slug: 'computadoras' },
    { name: 'Educación', slug: 'educación' },
    { name: 'Eventos', slug: 'eventos' },
    { name: 'Fotografía', slug: 'fotografía' },
    { name: 'Legal', slug: 'legal' },
    { name: 'Otros', slug: 'otros' },
    { name: 'Salud', slug: 'salud' },
    { name: 'Seguridad', slug: 'seguridad' },
    { name: 'Tattoo', slug: 'tattoo' },
    { name: 'Belleza', slug: 'belleza' },
    { name: 'Peluquería', slug: 'peluquería' },
    { name: 'Tela', slug: 'tela' },
    { name: 'Herrería', slug: 'herrería' },
    { name: 'Ventas', slug: 'ventas' },
    { name: 'Refrigeracion', slug: 'refrigeracion' },
    { name: 'Reparaciones', slug: 'reparaciones' },
    { name: 'Instalaciones', slug: 'instalaciones' }
  ];

  // Una situación cotidiana por rubro. Se usa en "Adivina el rubro" y como
  // ejemplo en el selector del "Antes / Después".
  var scenarios = [
    { category: 'Plomería', prompt: 'Se te pincha un caño y se inunda el piso.' },
    { category: 'Electricidad', prompt: 'Se corta la luz un domingo y en la casa de al lado tienen luz.' },
    { category: 'Electrodomésticos', prompt: 'La heladera hace un ruido raro y dejó de enfriar.' },
    { category: 'Estética', prompt: 'Querés un corte y un color nuevo para una salida.' },
    { category: 'Construcción', prompt: 'Querés agrandar la cocina y no sabés por dónde empezar.' },
    { category: 'Gasista', prompt: 'Se huele a gas en la cocina y querés que lo revisen.' },
    { category: 'Cerrajería', prompt: 'Te quedaste afuera y la llave quedó adentro.' },
    { category: 'Pintura', prompt: 'El living está despintado y querés cambiar el color.' },
    { category: 'Jardinería', prompt: 'El jardín se llenó de maleza y el pasto no crece.' },
    { category: 'Automotriz', prompt: 'El auto hace un ruido nuevo y no querés quedar a mitad de camino.' },
    { category: 'Carpintería', prompt: 'Necesitás un estante a medida para la biblioteca.' },
    { category: 'Computadoras', prompt: 'La compu no enciende y tenés que entregar un trabajo.' },
    { category: 'Educación', prompt: 'Querés tomar clases particulares de inglés.' },
    { category: 'Eventos', prompt: 'Armás un cumple y faltan la música y la torta.' },
    { category: 'Fotografía', prompt: 'Querés fotos lindas para tu perfil o para un evento.' },
    { category: 'Legal', prompt: 'Tenés un contrato de alquiler y querés que lo revisen.' },
    { category: 'Otros', prompt: 'Tenés un problema raro que no entra en ninguna lista.' },
    { category: 'Salud', prompt: 'Necesitás un control médico o un profesional a domicilio.' },
    { category: 'Seguridad', prompt: 'Querés poner cámaras o una alarma en casa.' },
    { category: 'Tattoo', prompt: 'Querés hacerte un tatuaje en la zona.' },
    { category: 'Belleza', prompt: 'Tenés una boda el sábado y querés arreglar uñas y maquillaje.' },
    { category: 'Peluquería', prompt: 'Necesitás un corte urgente antes de una reunión.' },
    { category: 'Tela', prompt: 'Querés una cortina hecha a medida para tu ventana.' },
    { category: 'Herrería', prompt: 'Querés una reja o un portón de hierro a medida.' },
    { category: 'Ventas', prompt: 'Querés vender algo y no sabés cómo llegar a más gente.' },
    { category: 'Refrigeracion', prompt: 'El aire acondicionado no enfría en pleno verano.' },
    { category: 'Reparaciones', prompt: 'Se rompió algo en casa y no sabés quién lo arregla.' },
    { category: 'Instalaciones', prompt: 'Querés instalar internet, luces o un sistema nuevo en casa.' }
  ];

  var facts = [
    'Mercurio convierte ideas y problemas cotidianos en herramientas digitales claras y funcionales.',
    'ServiciAR conecta vecinos con profesionales de la zona: contacto directo por WhatsApp, sin intermediarios.',
    'Las 28 especialidades que ves acá salen del catálogo público real de serviciar.info.',
    'Una idea simple, bien llevada, puede convertirse en una web que la gente usa todos los días.',
    'Cada solución empieza con una pregunta: ¿qué problema de todos los días podemos resolver mejor?',
    'Lo que hoy es una demo en el evento, mañana puede ser una herramienta para tu emprendimiento.'
  ];

  // Orden de las fatías de la ruleta, empezando por arriba y en sentido horario.
  var wheel = [
    { label: 'Reto express', kind: 'game', target: 'guess', text: 'Adiviná el rubro en 15 segundos.' },
    { label: 'Contanos una idea', kind: 'prompt', text: '¿Qué problema cotidiano te gustaría resolver con una app?' },
    { label: 'Dato de Mercurio', kind: 'fact', text: '' },
    { label: 'Llevate un sticker', kind: 'sticker', text: 'Pasate por el stand y pedí tu sticker de serviciAR.' },
    { label: 'Probá la web', kind: 'web', text: 'Entrá a serviciar.info y buscá un rubro.' },
    { label: 'Adivinala', kind: 'game', target: 'guess', text: 'Otra ronda de “Adivina el rubro”.' },
    { label: 'Pregunta rápida', kind: 'prompt', text: '¿Qué servicio buscaste por última vez y cómo lo encontraste?' },
    { label: 'Dato de serviciAR', kind: 'fact', text: '' }
  ];

  var beforeSteps = [
    'Preguntar en cuatro grupos de WhatsApp',
    'Buscar en Google y abrir seis pestañas',
    'Anotar teléfonos en un papel',
    'Llamar y esperar que contesten'
  ];

  var afterSteps = [
    'Entrar a serviciar.info y elegir el rubro',
    'Contactar al profesional por WhatsApp'
  ];

  window.EVENT_DATA = {
    site: site,
    categories: categories,
    scenarios: scenarios,
    facts: facts,
    wheel: wheel,
    beforeSteps: beforeSteps,
    afterSteps: afterSteps,
    seconds: 15,
    demoSeconds: 10
  };
})();
