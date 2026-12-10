<script setup>
import Totem from './Totem.vue'
import Console from './Console.vue'
// due sole pagine: "/" = totem, "/console" = telefono
const isConsole = location.pathname.startsWith('/console')
</script>

<template>
  <Console v-if="isConsole" />
  <Totem v-else />
</template>
