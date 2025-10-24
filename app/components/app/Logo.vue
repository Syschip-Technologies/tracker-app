<template>
    <!-- Progress Icon with visual adjustment -->
    <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 256 256"
    width="256"
    height="256"
    role="img"
    aria-labelledby="title desc"
    >
    <title id="title">Progress Icon</title>
    <desc id="desc">A squircle badge containing three vertical columns of blocks that step up from one to three, visually adjusted slightly top-left for optical balance.</desc>

    <defs>
        <!-- Subtle shadow for blocks -->
        <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="2" stdDeviation="2" flood-opacity="0.24"/>
        </filter>

        <!-- Accurate squircle using superellipse approximation (closed path) -->
        <path id="accurate-squircle" d="M128,8
        C156.8,8 183.2,10.4 203.6,19.2
        C224,28 241.2,43.2 246.4,67.2
        C248,77.6 248,88.8 248,128
        C248,167.2 248,178.4 246.4,188.8
        C241.2,212.8 224,228 203.6,236.8
        C183.2,245.6 156.8,248 128,248
        C99.2,248 72.8,245.6 52.4,236.8
        C32,228 14.8,212.8 9.6,188.8
        C8,178.4 8,167.2 8,128
        C8,88.8 8,77.6 9.6,67.2
        C14.8,43.2 32,28 52.4,19.2
        C72.8,10.4 99.2,8 128,8Z"/>

        <!-- Clip path to ensure a perfect squircle background -->
        <clipPath id="squircle-clip" clipPathUnits="userSpaceOnUse">
          <use href="#accurate-squircle" />
        </clipPath>
    </defs>

    <!-- Squircle badge background (clipped rect for crisp edges) -->
    <g clip-path="url(#squircle-clip)">
      <rect x="0" y="0" width="256" height="256" fill="#7a5aff"/>
    </g>

    <!-- Bars group (white blocks, slightly larger, nudged top-left) -->
    <g filter="url(#shadow)" fill="#ffffff" transform="translate(-6,-6)">
        <!-- Layout: block size 36x36, gap 12 -->

        <!-- Column 1: 1 block (bottom) -->
        <rect x="62" y="158" width="36" height="36" rx="9"/>

        <!-- Column 2: 2 blocks -->
        <rect x="110" y="110" width="36" height="36" rx="9"/>
        <rect x="110" y="158" width="36" height="36" rx="9"/>

        <!-- Column 3: 3 blocks -->
        <rect x="158" y="62" width="36" height="36" rx="9"/>
        <rect x="158" y="110" width="36" height="36" rx="9"/>
        <rect x="158" y="158" width="36" height="36" rx="9"/>
    </g>
    </svg>
</template>
