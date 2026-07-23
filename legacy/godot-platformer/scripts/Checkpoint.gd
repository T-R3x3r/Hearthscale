extends Area2D
class_name Checkpoint

@export var checkpoint_id = 0
@export var is_active = false

@onready var sprite = $Sprite2D
@onready var animation_player = $AnimationPlayer

var player = null
var has_been_activated = false

func _ready():
	body_entered.connect(_on_body_entered)
	
	# Add to checkpoints group
	add_to_group("checkpoints")
	
	# Set initial appearance
	update_appearance()

func _on_body_entered(body):
	if body is Player and not has_been_activated:
		activate_checkpoint()

func activate_checkpoint():
	if has_been_activated:
		return
	
	has_been_activated = true
	is_active = true
	
	# Play activation animation
	if animation_player and animation_player.has_animation("activate"):
		animation_player.play("activate")
	
	# Update appearance
	update_appearance()
	
	# Save checkpoint data
	save_checkpoint_data()
	
	print("Checkpoint " + str(checkpoint_id) + " activated!")

func update_appearance():
	if sprite:
		if is_active:
			sprite.modulate = Color.GREEN
		else:
			sprite.modulate = Color.GRAY

func save_checkpoint_data():
	# Save checkpoint data to global settings
	var checkpoint_data = {
		"checkpoint_id": checkpoint_id,
		"position": global_position,
		"level_scene": get_tree().current_scene.scene_file_path
	}
	
	# You could save this to a file or global variables
	# For now, we'll use a simple approach
	CheckpointManager.set_current_checkpoint(checkpoint_data)

func deactivate():
	is_active = false
	has_been_activated = false
	update_appearance()

# Static class for managing checkpoints
class CheckpointManager:
	static var current_checkpoint_data = {}
	
	static func set_current_checkpoint(data: Dictionary):
		current_checkpoint_data = data
	
	static func get_current_checkpoint():
		return current_checkpoint_data
	
	static func has_checkpoint():
		return current_checkpoint_data.has("checkpoint_id")
	
	static func clear_checkpoint():
		current_checkpoint_data = {} 