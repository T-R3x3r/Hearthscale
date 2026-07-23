extends Area2D
class_name Collectible

@export var collectible_type = "coin"
@export var value = 1
@export var rotation_speed = 2.0
@export var bob_speed = 2.0
@export var bob_height = 5.0

@onready var sprite = $Sprite2D
@onready var animation_player = $AnimationPlayer
@onready var collision_shape = $CollisionShape2D

var start_y: float
var collected = false

func _ready():
	start_y = global_position.y
	body_entered.connect(_on_body_entered)
	
	# Add to collectibles group
	add_to_group("collectibles")

func _physics_process(delta):
	if collected:
		return
	
	# Rotate the sprite
	if sprite:
		sprite.rotation += rotation_speed * delta
	
	# Bob up and down
	if sprite:
		var bob_offset = sin(Time.get_ticks_msec() * 0.001 * bob_speed) * bob_height
		sprite.position.y = start_y - global_position.y + bob_offset

func _on_body_entered(body):
	if collected:
		return
	
	if body.has_method("collect_item"):
		body.collect_item(collectible_type, value)
		collect()

func collect():
	if collected:
		return
	
	collected = true
	
	# Play collection animation
	if animation_player and animation_player.has_animation("collect"):
		animation_player.play("collect")
		await animation_player.animation_finished
	
	# Disable collision
	if collision_shape:
		collision_shape.set_deferred("disabled", true)
	
	# Hide sprite
	if sprite:
		sprite.visible = false
	
	# Queue free after a short delay
	await get_tree().create_timer(0.1).timeout
	queue_free() 