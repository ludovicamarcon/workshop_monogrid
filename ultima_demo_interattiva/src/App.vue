<script setup>
import Totem from './Totem.vue'
import Console from './Console.vue'
// due sole pagine: "/" = totem, "/console" = dispositivo
const isConsole = location.pathname.startsWith('/console')
if (isConsole) document.documentElement.classList.add('console') // dispositivo: sfondo nero e testi bianchi
</script>

<template>
  <Console v-if="isConsole" />
  <Totem v-else />
</template>
