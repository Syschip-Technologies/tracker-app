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

        <!-- Squircle path generator: approximated using superellipse (p=4) -->
        <path id="squircle" d="M128,16
        C190,16 240,66 240,128
        C240,190 190,240 128,240
        C66,240 16,190 16,128
        C16,66 66,16 128,16Z"/>
    </defs>

    <!-- Squircle badge with flat background color -->
    <use href="#squircle" fill="#bba8ff"/>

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