extends Camera2D
class_name GameCamera

@export var follow_speed = 5.0
@export var look_ahead_factor = 0.1
@export var shake_decay = 5.0
@export var shake_intensity = 10.0

var target: Node2D = null
var shake_timer = 0.0
var shake_offset = Vector2.ZERO

func _ready():
	# Find the player automatically
	target = get_tree().get_first_node_in_group("player")
	if target == null:
		# Fallback: find any Player node
		target = get_tree().get_first_node_in_group("Player")

func _physics_process(delta):
	if target == null:
		return
	
	# Calculate target position with look ahead
	var target_pos = target.global_position
	var look_ahead = Vector2.ZERO
	
	if target is CharacterBody2D:
		var velocity = target.velocity
		look_ahead = velocity * look_ahead_factor
	
	# Smooth follow
	var desired_pos = target_pos + look_ahead
	global_position = global_position.lerp(desired_pos, follow_speed * delta)
	
	# Handle screen shake
	if shake_timer > 0:
		shake_timer -= delta
		shake_offset = Vector2(
			randf_range(-shake_intensity, shake_intensity),
			randf_range(-shake_intensity, shake_intensity)
		)
		offset = shake_offset
	else:
		offset = Vector2.ZERO

func shake(duration: float, intensity: float = 10.0):
	shake_timer = duration
	shake_intensity = intensity 