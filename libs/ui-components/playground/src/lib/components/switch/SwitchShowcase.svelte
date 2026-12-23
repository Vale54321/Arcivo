<script lang="ts">
	import SwitchStates from './examples/SwitchStates.svelte';
	import { exampleCode } from '../../shared/exampleCode';
	import Section from '../../shared/Section.svelte';
</script>

<Section
	title="States"
	description="The label, the description and an error are announced together with the switch."
	code={exampleCode('SwitchStates.svelte')}
>
	<SwitchStates />
</Section>
